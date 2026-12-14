/**
 * Milvus/chess_rules_ai_engine.js
 * 「棋逢对手 · 东汉弈林」五大棋道纯规则与本地 AI 引擎
 * 支持：
 *   1. gomoku  — 五子棋 · 五子弈道 (15x15)
 *   2. reversi — 黑白翻转棋 · 阴阳翻覆 (8x8)
 *   3. xiangqi — 中国象棋 · 楚汉沙盘 (9x10)
 *   4. go9     — 九路围棋 · 方寸手谈 (9x9)
 *   5. jungle  — 东汉斗兽棋 · 奇兽演武 (7x9)
 *
 * 设计原则：
 *   - 0 DOM / 0 React 依赖，可直接在 Node.js 运行全套规则与 AI 压测；
 *   - 0 Emoji，全纯文本/数据结构输出；
 *   - 统一 GameAdapter 策略契约，便于 UI 层零耦合渲染。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ChessRulesAIEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var COL_LETTERS = "ABCDEFGHIJKLMNO";

  function clone2D(grid) {
    var out = new Array(grid.length);
    for (var r = 0; r < grid.length; r++) {
      var row = grid[r];
      var next = new Array(row.length);
      for (var c = 0; c < row.length; c++) {
        var cell = row[c];
        next[c] = cell && typeof cell === "object" ? Object.assign({}, cell) : cell;
      }
      out[r] = next;
    }
    return out;
  }

  function pickTopRandom(scored, topN) {
    if (!scored.length) return null;
    scored.sort(function (a, b) {
      return b.score - a.score;
    });
    var limit = Math.min(topN, scored.length);
    var bestScore = scored[0].score;
    var pool = [];
    for (var i = 0; i < limit; i++) {
      if (bestScore - scored[i].score <= Math.max(25, Math.abs(bestScore) * 0.12)) {
        pool.push(scored[i]);
      }
    }
    if (!pool.length) return scored[0].move;
    return pool[Math.floor(Math.random() * pool.length)].move;
  }

  // =========================================================================
  // 1. 五子棋 · 五子弈道 (15x15 Gomoku)
  // =========================================================================
  var GomokuAdapter = (function () {
    var SIZE = 15;
    var DIRS = [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1]
    ];

    function createInitialState() {
      var board = [];
      for (var r = 0; r < SIZE; r++) {
        board.push(new Array(SIZE).fill(0));
      }
      return {
        gameId: "gomoku",
        board: board,
        turn: 1, // 1=玩家黑棋, 2=名士白棋
        status: "playing", // playing | player_win | ai_win | draw
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 0, p2: 0 },
        meta: {}
      };
    }

    function checkFive(board, r, c, side) {
      for (var d = 0; d < DIRS.length; d++) {
        var dr = DIRS[d][1];
        var dc = DIRS[d][0];
        var line = [{ r: r, c: c }];
        for (var s = 1; s < 5; s++) {
          var nr = r + dr * s;
          var nc = c + dc * s;
          if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || board[nr][nc] !== side) break;
          line.push({ r: nr, c: nc });
        }
        for (var s2 = 1; s2 < 5; s2++) {
          var pr = r - dr * s2;
          var pc = c - dc * s2;
          if (pr < 0 || pr >= SIZE || pc < 0 || pc >= SIZE || board[pr][pc] !== side) break;
          line.unshift({ r: pr, c: pc });
        }
        if (line.length >= 5) return line;
      }
      return null;
    }

    function scoreLinePoint(board, r, c, side) {
      var total = 0;
      var openThrees = 0;
      var fours = 0;
      for (var d = 0; d < DIRS.length; d++) {
        var dr = DIRS[d][1];
        var dc = DIRS[d][0];
        var count = 1;
        var openEnds = 0;

        var nr = r + dr;
        var nc = c + dc;
        while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === side) {
          count++;
          nr += dr;
          nc += dc;
        }
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === 0) {
          openEnds++;
        }

        var pr = r - dr;
        var pc = c - dc;
        while (pr >= 0 && pr < SIZE && pc >= 0 && pc < SIZE && board[pr][pc] === side) {
          count++;
          pr -= dr;
          pc -= dc;
        }
        if (pr >= 0 && pr < SIZE && pc >= 0 && pc < SIZE && board[pr][pc] === 0) {
          openEnds++;
        }

        if (count >= 5) {
          total += 1000000;
        } else if (count === 4) {
          if (openEnds === 2) {
            total += 90000;
            fours += 2;
          } else if (openEnds === 1) {
            total += 14000;
            fours += 1;
          }
        } else if (count === 3) {
          if (openEnds === 2) {
            total += 8500;
            openThrees++;
          } else if (openEnds === 1) {
            total += 950;
          }
        } else if (count === 2) {
          if (openEnds === 2) total += 650;
          else if (openEnds === 1) total += 120;
        } else if (count === 1 && openEnds === 2) {
          total += 24;
        }
      }
      if (fours >= 2) total += 60000;
      if (fours >= 1 && openThrees >= 1) total += 45000;
      if (openThrees >= 2) total += 32000;
      return total;
    }

    function getCandidateMoves(board, radius) {
      var rDist = radius || 2;
      var hasStone = false;
      var mark = new Uint8Array(SIZE * SIZE);
      var list = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] !== 0) {
            hasStone = true;
            for (var dr = -rDist; dr <= rDist; dr++) {
              for (var dc = -rDist; dc <= rDist; dc++) {
                var nr = r + dr;
                var nc = c + dc;
                if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === 0) {
                  var idx = nr * SIZE + nc;
                  if (!mark[idx]) {
                    mark[idx] = 1;
                    list.push({ r: nr, c: nc });
                  }
                }
              }
            }
          }
        }
      }
      if (!hasStone) return [{ r: 7, c: 7 }];
      return list;
    }

    function getLegalMoves(state) {
      if (state.status !== "playing") return [];
      var moves = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (state.board[r][c] === 0) moves.push({ r: r, c: c });
        }
      }
      return moves;
    }

    function applyMove(state, move) {
      if (state.status !== "playing" || !move) return state;
      var r = move.r;
      var c = move.c;
      if (r < 0 || r >= SIZE || c < 0 || c >= SIZE || state.board[r][c] !== 0) return state;

      var side = state.turn;
      var nextBoard = clone2D(state.board);
      nextBoard[r][c] = side;
      var winLine = checkFive(nextBoard, r, c, side);
      var moveCount = state.moveCount + 1;
      var status = "playing";
      var winner = 0;
      if (winLine) {
        status = side === 1 ? "player_win" : "ai_win";
        winner = side;
      } else if (moveCount >= SIZE * SIZE) {
        status = "draw";
      }

      return {
        gameId: "gomoku",
        board: nextBoard,
        turn: status === "playing" ? (side === 1 ? 2 : 1) : side,
        status: status,
        winner: winner,
        winningLine: winLine,
        moveCount: moveCount,
        lastMove: { r: r, c: c, side: side },
        scores: {
          p1: Math.ceil(moveCount / 2),
          p2: Math.floor(moveCount / 2)
        },
        meta: {
          importantEvent: winLine ? "五子连珠" : ""
        }
      };
    }

    function evaluateBoardQuick(board, side) {
      var opp = side === 1 ? 2 : 1;
      var cands = getCandidateMoves(board, 1);
      var bestSelf = 0;
      var bestOpp = 0;
      for (var i = 0; i < cands.length; i++) {
        var m = cands[i];
        var s = scoreLinePoint(board, m.r, m.c, side);
        var o = scoreLinePoint(board, m.r, m.c, opp);
        if (s > bestSelf) bestSelf = s;
        if (o > bestOpp) bestOpp = o;
      }
      return bestSelf - bestOpp * 1.08;
    }

    function computeAiMove(state, difficulty) {
      if (state.status !== "playing") return null;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var cands = getCandidateMoves(state.board, 2);
      if (!cands.length) return null;

      var scored = [];
      for (var i = 0; i < cands.length; i++) {
        var m = cands[i];
        var atk = scoreLinePoint(state.board, m.r, m.c, side);
        var def = scoreLinePoint(state.board, m.r, m.c, opp);
        var centerBonus = (14 - Math.abs(m.r - 7) - Math.abs(m.c - 7)) * 4;
        var val = atk * 1.15 + def * 1.05 + centerBonus;
        if (atk >= 1000000) return m; // 必胜立刻落子
        scored.push({ move: m, score: val, atk: atk, def: def });
      }
      scored.sort(function (a, b) {
        return b.score - a.score;
      });

      // 必防冲四/成五
      if (scored[0].def >= 1000000) return scored[0].move;

      if (difficulty === "easy") {
        return pickTopRandom(scored, 5);
      }

      if (difficulty === "hard" && scored.length > 1) {
        // 2层极小极大前瞻：取前 8 个最强候选
        var topK = scored.slice(0, Math.min(8, scored.length));
        var bestMove = topK[0].move;
        var bestVal = -Infinity;
        for (var j = 0; j < topK.length; j++) {
          var cand = topK[j].move;
          state.board[cand.r][cand.c] = side;
          var oppCands = getCandidateMoves(state.board, 2);
          var worstReply = Infinity;
          var oppScored = [];
          for (var k = 0; k < oppCands.length; k++) {
            var om = oppCands[k];
            var oAtk = scoreLinePoint(state.board, om.r, om.c, opp);
            var oDef = scoreLinePoint(state.board, om.r, om.c, side);
            oppScored.push({ move: om, score: oAtk * 1.15 + oDef });
          }
          oppScored.sort(function (a, b) {
            return b.score - a.score;
          });
          var replyPool = oppScored.slice(0, Math.min(4, oppScored.length));
          if (!replyPool.length) {
            worstReply = topK[j].score;
          } else {
            for (var q = 0; q < replyPool.length; q++) {
              var rm = replyPool[q].move;
              state.board[rm.r][rm.c] = opp;
              var evalVal = checkFive(state.board, rm.r, rm.c, opp)
                ? -900000
                : evaluateBoardQuick(state.board, side) + topK[j].score * 0.18;
              state.board[rm.r][rm.c] = 0;
              if (evalVal < worstReply) worstReply = evalVal;
            }
          }
          state.board[cand.r][cand.c] = 0;
          if (worstReply > bestVal) {
            bestVal = worstReply;
            bestMove = cand;
          }
        }
        return bestMove;
      }

      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      return COL_LETTERS[move.c] + (move.r + 1);
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未落子";
      return (
        "棋种：五子棋（15路宣纸盘），第 " +
        state.moveCount +
        " 手。楼主执黑刚落于【" +
        pStr +
        "】，你执白落于【" +
        aStr +
        "】。局势状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "gomoku",
      name: "五子弈道",
      shortName: "五子棋",
      subtitle: "十五路宣纸 · 连珠心理战",
      badge: "经典连珠",
      boardMode: "intersection",
      cols: SIZE,
      rows: SIZE,
      supportsPass: false,
      rewardBase: 15,
      rulesSummary: [
        "楼主执黑先行，名士执白后行，落子于棋盘交叉点。",
        "横、竖、斜任意方向率先连成五子即为获胜。",
        "支持三档难度与随时悔棋，名士会针对你的落子发动心理诱导。"
      ],
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 2. 黑白翻转棋 · 阴阳翻覆 (8x8 Othello / Reversi)
  // =========================================================================
  var ReversiAdapter = (function () {
    var SIZE = 8;
    var DIRS = [
      [-1, -1], [-1, 0], [-1, 1],
      [0, -1],           [0, 1],
      [1, -1],  [1, 0],  [1, 1]
    ];
    var WEIGHTS = [
      [120, -25, 20,  5,  5, 20, -25, 120],
      [-25, -45, -5, -5, -5, -5, -45, -25],
      [ 20,  -5, 15,  3,  3, 15,  -5,  20],
      [  5,  -5,  3,  3,  3,  3,  -5,   5],
      [  5,  -5,  3,  3,  3,  3,  -5,   5],
      [ 20,  -5, 15,  3,  3, 15,  -5,  20],
      [-25, -45, -5, -5, -5, -5, -45, -25],
      [120, -25, 20,  5,  5, 20, -25, 120]
    ];

    function countPieces(board) {
      var p1 = 0;
      var p2 = 0;
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] === 1) p1++;
          else if (board[r][c] === 2) p2++;
        }
      }
      return { p1: p1, p2: p2 };
    }

    function getFlips(board, r, c, side) {
      if (board[r][c] !== 0) return [];
      var opp = side === 1 ? 2 : 1;
      var allFlips = [];
      for (var d = 0; d < DIRS.length; d++) {
        var dr = DIRS[d][0];
        var dc = DIRS[d][1];
        var nr = r + dr;
        var nc = c + dc;
        var line = [];
        while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === opp) {
          line.push({ r: nr, c: nc });
          nr += dr;
          nc += dc;
        }
        if (line.length > 0 && nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] === side) {
          for (var i = 0; i < line.length; i++) allFlips.push(line[i]);
        }
      }
      return allFlips;
    }

    function getLegalMovesForBoard(board, side) {
      var moves = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          var flips = getFlips(board, r, c, side);
          if (flips.length > 0) {
            moves.push({ r: r, c: c, flips: flips });
          }
        }
      }
      return moves;
    }

    function createInitialState() {
      var board = [];
      for (var r = 0; r < SIZE; r++) board.push(new Array(SIZE).fill(0));
      board[3][3] = 2;
      board[4][4] = 2;
      board[3][4] = 1;
      board[4][3] = 1;
      return {
        gameId: "reversi",
        board: board,
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 2, p2: 2 },
        meta: { lastFlips: [], skippedNotice: "" }
      };
    }

    function getLegalMoves(state, sideOverride) {
      if (state.status !== "playing") return [];
      return getLegalMovesForBoard(state.board, sideOverride || state.turn);
    }

    function applyMove(state, move) {
      if (state.status !== "playing" || !move) return state;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var flips = getFlips(state.board, move.r, move.c, side);
      if (!flips.length) return state;

      var nextBoard = clone2D(state.board);
      nextBoard[move.r][move.c] = side;
      for (var i = 0; i < flips.length; i++) {
        nextBoard[flips[i].r][flips[i].c] = side;
      }

      var counts = countPieces(nextBoard);
      var oppMoves = getLegalMovesForBoard(nextBoard, opp);
      var selfMoves = getLegalMovesForBoard(nextBoard, side);

      var nextTurn = opp;
      var status = "playing";
      var winner = 0;
      var skippedNotice = "";

      if (oppMoves.length === 0 && selfMoves.length === 0) {
        if (counts.p1 > counts.p2) {
          status = "player_win";
          winner = 1;
        } else if (counts.p2 > counts.p1) {
          status = "ai_win";
          winner = 2;
        } else {
          status = "draw";
        }
      } else if (oppMoves.length === 0) {
        nextTurn = side;
        skippedNotice = opp === 2 ? "名士无子可落，楼主连下一手" : "楼主无子可落，名士连下一手";
      }

      var isCorner = (move.r === 0 || move.r === 7) && (move.c === 0 || move.c === 7);

      return {
        gameId: "reversi",
        board: nextBoard,
        turn: nextTurn,
        status: status,
        winner: winner,
        winningLine: null,
        moveCount: state.moveCount + 1,
        lastMove: { r: move.r, c: move.c, side: side, flippedCount: flips.length },
        scores: counts,
        meta: {
          lastFlips: flips,
          skippedNotice: skippedNotice,
          importantEvent: isCorner ? "抢占四角" : flips.length >= 4 ? "大翻" + flips.length + "子" : ""
        }
      };
    }

    function evalReversi(board, aiSide) {
      var opp = aiSide === 1 ? 2 : 1;
      var posScore = 0;
      var aiCount = 0;
      var oppCount = 0;
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          var v = board[r][c];
          if (v === aiSide) {
            posScore += WEIGHTS[r][c];
            aiCount++;
          } else if (v === opp) {
            posScore -= WEIGHTS[r][c];
            oppCount++;
          }
        }
      }
      var total = aiCount + oppCount;
      if (total >= 56) {
        // 收官阶段直接看子数差
        return (aiCount - oppCount) * 40 + posScore * 0.5;
      }
      var aiMob = getLegalMovesForBoard(board, aiSide).length;
      var oppMob = getLegalMovesForBoard(board, opp).length;
      return posScore + (aiMob - oppMob) * 14 + (aiCount - oppCount) * 2;
    }

    function alphaBeta(board, depth, alpha, beta, curSide, aiSide) {
      var moves = getLegalMovesForBoard(board, curSide);
      var opp = curSide === 1 ? 2 : 1;
      if (depth === 0) {
        return evalReversi(board, aiSide);
      }
      if (!moves.length) {
        var oppMoves = getLegalMovesForBoard(board, opp);
        if (!oppMoves.length) {
          var cnt = countPieces(board);
          var diff = aiSide === 2 ? cnt.p2 - cnt.p1 : cnt.p1 - cnt.p2;
          return diff > 0 ? 100000 + diff : diff < 0 ? -100000 + diff : 0;
        }
        return alphaBeta(board, depth - 1, alpha, beta, opp, aiSide);
      }

      var maximizing = curSide === aiSide;
      if (maximizing) {
        var maxVal = -Infinity;
        for (var i = 0; i < moves.length; i++) {
          var nb = clone2D(board);
          nb[moves[i].r][moves[i].c] = curSide;
          for (var f = 0; f < moves[i].flips.length; f++) {
            nb[moves[i].flips[f].r][moves[i].flips[f].c] = curSide;
          }
          var v = alphaBeta(nb, depth - 1, alpha, beta, opp, aiSide);
          if (v > maxVal) maxVal = v;
          if (v > alpha) alpha = v;
          if (beta <= alpha) break;
        }
        return maxVal;
      } else {
        var minVal = Infinity;
        for (var j = 0; j < moves.length; j++) {
          var nb2 = clone2D(board);
          nb2[moves[j].r][moves[j].c] = curSide;
          for (var f2 = 0; f2 < moves[j].flips.length; f2++) {
            nb2[moves[j].flips[f2].r][moves[j].flips[f2].c] = curSide;
          }
          var v2 = alphaBeta(nb2, depth - 1, alpha, beta, opp, aiSide);
          if (v2 < minVal) minVal = v2;
          if (v2 < beta) beta = v2;
          if (beta <= alpha) break;
        }
        return minVal;
      }
    }

    function computeAiMove(state, difficulty) {
      if (state.status !== "playing") return null;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var moves = getLegalMovesForBoard(state.board, side);
      if (!moves.length) return null;

      var depth = difficulty === "hard" ? 4 : difficulty === "normal" ? 3 : 1;
      var scored = [];
      for (var i = 0; i < moves.length; i++) {
        var nb = clone2D(state.board);
        nb[moves[i].r][moves[i].c] = side;
        for (var f = 0; f < moves[i].flips.length; f++) {
          nb[moves[i].flips[f].r][moves[i].flips[f].c] = side;
        }
        var score = alphaBeta(nb, depth - 1, -Infinity, Infinity, opp, side);
        scored.push({ move: moves[i], score: score });
      }
      if (difficulty === "easy") return pickTopRandom(scored, 4);
      scored.sort(function (a, b) {
        return b.score - a.score;
      });
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      return COL_LETTERS[move.c] + (move.r + 1);
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未落子";
      return (
        "棋种：黑白翻转棋（阴阳翻覆 8x8），当前子数 黑" +
        state.scores.p1 +
        " : 白" +
        state.scores.p2 +
        "。楼主刚落于【" +
        pStr +
        "】，你落于【" +
        aStr +
        "】。" +
        (state.meta && state.meta.importantEvent ? "亮点：" + state.meta.importantEvent + "。" : "") +
        "状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "reversi",
      name: "阴阳翻覆",
      shortName: "黑白棋",
      subtitle: "八路方阵 · 夹吃翻盘定四角",
      badge: "翻转博弈",
      boardMode: "cell",
      cols: SIZE,
      rows: SIZE,
      supportsPass: false,
      rewardBase: 18,
      rulesSummary: [
        "落子必须能与己方另一枚棋子在横、竖、斜方向夹住对方棋子，并将其全部翻转。",
        "四角位置永不会被翻，切忌轻易把星位（角旁斜格）让给对手。",
        "一方无合法落点时自动停一手；双方均无棋可落时子多者胜。"
      ],
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 3. 中国象棋 · 楚汉沙盘 (9x10 Xiangqi)
  // =========================================================================
  var XiangqiAdapter = (function () {
    var ROWS = 10;
    var COLS = 9;
    // side 1 = 红方(玩家, 下方 rows 5..9), side 2 = 黑方(名士, 上方 rows 0..4)
    var PIECE_NAMES = {
      "1K": "帅", "1A": "仕", "1E": "相", "1H": "马", "1R": "车", "1C": "炮", "1P": "兵",
      "2K": "将", "2A": "士", "2E": "象", "2H": "马", "2R": "车", "2C": "炮", "2P": "卒"
    };
    var PIECE_VALUES = { K: 10000, R: 900, C: 450, H: 400, E: 200, A: 200, P: 100 };

    // 简明子力位置表 (以红方视角 row 0=黑底线, row 9=红底线)
    var PAWN_PST_RED = [
      [ 9,  9,  9, 11, 13, 11,  9,  9,  9],
      [19, 24, 34, 42, 44, 42, 34, 24, 19],
      [19, 24, 32, 37, 37, 37, 32, 24, 19],
      [19, 23, 27, 29, 30, 29, 27, 23, 19],
      [14, 18, 20, 27, 29, 27, 20, 18, 14],
      [ 7,  0, 13,  0, 16,  0, 13,  0,  7],
      [ 7,  0,  7,  0, 15,  0,  7,  0,  7],
      [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
      [ 0,  0,  0,  0,  0,  0,  0,  0,  0],
      [ 0,  0,  0,  0,  0,  0,  0,  0,  0]
    ];

    function makePiece(side, type) {
      return { side: side, type: type, label: PIECE_NAMES[side + type] };
    }

    function createInitialState() {
      var b = [];
      for (var r = 0; r < ROWS; r++) b.push(new Array(COLS).fill(null));

      // 黑方 (上方, side=2)
      var back = ["R", "H", "E", "A", "K", "A", "E", "H", "R"];
      for (var c = 0; c < COLS; c++) {
        b[0][c] = makePiece(2, back[c]);
        b[9][c] = makePiece(1, back[c]);
      }
      b[2][1] = makePiece(2, "C");
      b[2][7] = makePiece(2, "C");
      b[7][1] = makePiece(1, "C");
      b[7][7] = makePiece(1, "C");
      for (var p = 0; p < COLS; p += 2) {
        b[3][p] = makePiece(2, "P");
        b[6][p] = makePiece(1, "P");
      }

      return {
        gameId: "xiangqi",
        board: b,
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 16, p2: 16 },
        meta: { inCheck: false, capturedText: "" }
      };
    }

    function countSidePieces(board) {
      var p1 = 0;
      var p2 = 0;
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          if (board[r][c]) {
            if (board[r][c].side === 1) p1++;
            else p2++;
          }
        }
      }
      return { p1: p1, p2: p2 };
    }

    function findKing(board, side) {
      for (var r = 0; r < ROWS; r++) {
        for (var c = 3; c <= 5; c++) {
          var p = board[r][c];
          if (p && p.side === side && p.type === "K") return { r: r, c: c };
        }
      }
      return null;
    }

    function inPalace(r, c, side) {
      if (c < 3 || c > 5) return false;
      return side === 1 ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
    }

    function genPseudoMovesForPiece(board, r, c) {
      var p = board[r][c];
      if (!p) return [];
      var side = p.side;
      var moves = [];
      var add = function (tr, tc) {
        if (tr < 0 || tr >= ROWS || tc < 0 || tc >= COLS) return;
        var target = board[tr][tc];
        if (!target || target.side !== side) {
          moves.push({ fromR: r, fromC: c, toR: tr, toC: tc });
        }
      };

      if (p.type === "K") {
        var kd = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var i = 0; i < 4; i++) {
          var nr = r + kd[i][0];
          var nc = c + kd[i][1];
          if (inPalace(nr, nc, side)) add(nr, nc);
        }
      } else if (p.type === "A") {
        var ad = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
        for (var i2 = 0; i2 < 4; i2++) {
          var nr2 = r + ad[i2][0];
          var nc2 = c + ad[i2][1];
          if (inPalace(nr2, nc2, side)) add(nr2, nc2);
        }
      } else if (p.type === "E") {
        var ed = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
        for (var i3 = 0; i3 < 4; i3++) {
          var nr3 = r + ed[i3][0];
          var nc3 = c + ed[i3][1];
          var er = r + ed[i3][0] / 2;
          var ec = c + ed[i3][1] / 2;
          if (nr3 < 0 || nr3 >= ROWS || nc3 < 0 || nc3 >= COLS) continue;
          if (side === 1 && nr3 < 5) continue;
          if (side === 2 && nr3 > 4) continue;
          if (board[er][ec]) continue; // 塞象眼
          add(nr3, nc3);
        }
      } else if (p.type === "H") {
        var hd = [
          [-2, -1, -1, 0], [-2, 1, -1, 0],
          [2, -1, 1, 0],   [2, 1, 1, 0],
          [-1, -2, 0, -1], [1, -2, 0, -1],
          [-1, 2, 0, 1],   [1, 2, 0, 1]
        ];
        for (var i4 = 0; i4 < 8; i4++) {
          var lr = r + hd[i4][2];
          var lc = c + hd[i4][3];
          if (lr < 0 || lr >= ROWS || lc < 0 || lc >= COLS) continue;
          if (board[lr][lc]) continue; // 蹩马腿
          add(r + hd[i4][0], c + hd[i4][1]);
        }
      } else if (p.type === "R") {
        var rd = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var d = 0; d < 4; d++) {
          var sr = r + rd[d][0];
          var sc = c + rd[d][1];
          while (sr >= 0 && sr < ROWS && sc >= 0 && sc < COLS) {
            if (!board[sr][sc]) {
              moves.push({ fromR: r, fromC: c, toR: sr, toC: sc });
            } else {
              if (board[sr][sc].side !== side) {
                moves.push({ fromR: r, fromC: c, toR: sr, toC: sc });
              }
              break;
            }
            sr += rd[d][0];
            sc += rd[d][1];
          }
        }
      } else if (p.type === "C") {
        var cd = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (var d2 = 0; d2 < 4; d2++) {
          var cr = r + cd[d2][0];
          var cc = c + cd[d2][1];
          var jumped = false;
          while (cr >= 0 && cr < ROWS && cc >= 0 && cc < COLS) {
            if (!jumped) {
              if (!board[cr][cc]) {
                moves.push({ fromR: r, fromC: c, toR: cr, toC: cc });
              } else {
                jumped = true;
              }
            } else {
              if (board[cr][cc]) {
                if (board[cr][cc].side !== side) {
                  moves.push({ fromR: r, fromC: c, toR: cr, toC: cc });
                }
                break;
              }
            }
            cr += cd[d2][0];
            cc += cd[d2][1];
          }
        }
      } else if (p.type === "P") {
        var forward = side === 1 ? -1 : 1;
        add(r + forward, c);
        var crossed = side === 1 ? r <= 4 : r >= 5;
        if (crossed) {
          add(r, c - 1);
          add(r, c + 1);
        }
      }
      return moves;
    }

    function isKingInCheck(board, side) {
      var king = findKing(board, side);
      if (!king) return true;
      var opp = side === 1 ? 2 : 1;

      // 1. 将帅照面检查
      var oppKing = findKing(board, opp);
      if (oppKing && oppKing.c === king.c) {
        var minR = Math.min(king.r, oppKing.r);
        var maxR = Math.max(king.r, oppKing.r);
        var blocked = false;
        for (var mr = minR + 1; mr < maxR; mr++) {
          if (board[mr][king.c]) {
            blocked = true;
            break;
          }
        }
        if (!blocked) return true;
      }

      // 2. 敌方子力是否可攻击我方将/帅
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = board[r][c];
          if (!p || p.side !== opp) continue;
          var pMoves = genPseudoMovesForPiece(board, r, c);
          for (var i = 0; i < pMoves.length; i++) {
            if (pMoves[i].toR === king.r && pMoves[i].toC === king.c) return true;
          }
        }
      }
      return false;
    }

    function getLegalMovesForBoard(board, side) {
      var legal = [];
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = board[r][c];
          if (!p || p.side !== side) continue;
          var pMoves = genPseudoMovesForPiece(board, r, c);
          for (var i = 0; i < pMoves.length; i++) {
            var m = pMoves[i];
            var saved = board[m.toR][m.toC];
            board[m.toR][m.toC] = p;
            board[m.fromR][m.fromC] = null;
            if (!isKingInCheck(board, side)) {
              legal.push(m);
            }
            board[m.fromR][m.fromC] = p;
            board[m.toR][m.toC] = saved;
          }
        }
      }
      return legal;
    }

    function getLegalMoves(state, sideOverride) {
      if (state.status !== "playing") return [];
      return getLegalMovesForBoard(state.board, sideOverride || state.turn);
    }

    function applyMove(state, move) {
      if (state.status !== "playing" || !move) return state;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var piece = state.board[move.fromR] && state.board[move.fromR][move.fromC];
      if (!piece || piece.side !== side) return state;

      // 校验合法性
      var legal = getLegalMovesForBoard(state.board, side);
      var ok = false;
      for (var i = 0; i < legal.length; i++) {
        if (
          legal[i].fromR === move.fromR &&
          legal[i].fromC === move.fromC &&
          legal[i].toR === move.toR &&
          legal[i].toC === move.toC
        ) {
          ok = true;
          break;
        }
      }
      if (!ok) return state;

      var nextBoard = clone2D(state.board);
      var captured = nextBoard[move.toR][move.toC];
      nextBoard[move.toR][move.toC] = piece;
      nextBoard[move.fromR][move.fromC] = null;

      var oppInCheck = isKingInCheck(nextBoard, opp);
      var oppLegal = getLegalMovesForBoard(nextBoard, opp);

      var status = "playing";
      var winner = 0;
      if (oppLegal.length === 0) {
        status = side === 1 ? "player_win" : "ai_win";
        winner = side;
      } else if (state.moveCount >= 180) {
        status = "draw";
      }

      var eventText = "";
      if (status !== "playing" && status !== "draw") eventText = "绝杀";
      else if (oppInCheck) eventText = "将军";
      else if (captured) eventText = "吃" + captured.label;

      return {
        gameId: "xiangqi",
        board: nextBoard,
        turn: status === "playing" ? opp : side,
        status: status,
        winner: winner,
        winningLine: null,
        moveCount: state.moveCount + 1,
        lastMove: {
          fromR: move.fromR,
          fromC: move.fromC,
          toR: move.toR,
          toC: move.toC,
          side: side,
          pieceLabel: piece.label,
          capturedLabel: captured ? captured.label : ""
        },
        scores: countSidePieces(nextBoard),
        meta: {
          inCheck: oppInCheck,
          importantEvent: eventText
        }
      };
    }

    function evaluateXiangqi(board, aiSide) {
      var score = 0;
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = board[r][c];
          if (!p) continue;
          var val = PIECE_VALUES[p.type] || 0;
          if (p.type === "P") {
            val += p.side === 1 ? PAWN_PST_RED[r][c] : PAWN_PST_RED[9 - r][c];
          } else if (p.type === "H" || p.type === "C" || p.type === "R") {
            // 中路与前压微调
            var centerBonus = 4 - Math.abs(c - 4);
            var advance = p.side === 1 ? 9 - r : r;
            val += centerBonus * 6 + advance * 3;
          }
          score += p.side === aiSide ? val : -val;
        }
      }
      return score;
    }

    function orderMoves(board, moves) {
      moves.sort(function (a, b) {
        var ta = board[a.toR][a.toC];
        var tb = board[b.toR][b.toC];
        var va = ta ? PIECE_VALUES[ta.type] * 10 : 0;
        var vb = tb ? PIECE_VALUES[tb.type] * 10 : 0;
        return vb - va;
      });
      return moves;
    }

    function alphaBeta(board, depth, alpha, beta, curSide, aiSide) {
      if (depth === 0) return evaluateXiangqi(board, aiSide);
      var moves = orderMoves(board, getLegalMovesForBoard(board, curSide));
      if (!moves.length) {
        return curSide === aiSide ? -90000 - depth * 100 : 90000 + depth * 100;
      }
      var opp = curSide === 1 ? 2 : 1;
      if (curSide === aiSide) {
        var maxV = -Infinity;
        for (var i = 0; i < moves.length; i++) {
          var m = moves[i];
          var mover = board[m.fromR][m.fromC];
          var cap = board[m.toR][m.toC];
          board[m.toR][m.toC] = mover;
          board[m.fromR][m.fromC] = null;
          var v = alphaBeta(board, depth - 1, alpha, beta, opp, aiSide);
          board[m.fromR][m.fromC] = mover;
          board[m.toR][m.toC] = cap;
          if (v > maxV) maxV = v;
          if (v > alpha) alpha = v;
          if (beta <= alpha) break;
        }
        return maxV;
      } else {
        var minV = Infinity;
        for (var j = 0; j < moves.length; j++) {
          var m2 = moves[j];
          var mover2 = board[m2.fromR][m2.fromC];
          var cap2 = board[m2.toR][m2.toC];
          board[m2.toR][m2.toC] = mover2;
          board[m2.fromR][m2.fromC] = null;
          var v2 = alphaBeta(board, depth - 1, alpha, beta, opp, aiSide);
          board[m2.fromR][m2.fromC] = mover2;
          board[m2.toR][m2.toC] = cap2;
          if (v2 < minV) minV = v2;
          if (v2 < beta) beta = v2;
          if (beta <= alpha) break;
        }
        return minV;
      }
    }

    function computeAiMove(state, difficulty) {
      if (state.status !== "playing") return null;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var workBoard = clone2D(state.board);
      var moves = orderMoves(workBoard, getLegalMovesForBoard(workBoard, side));
      if (!moves.length) return null;

      var depth = difficulty === "hard" ? 3 : difficulty === "normal" ? 2 : 1;
      var scored = [];
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i];
        var mover = workBoard[m.fromR][m.fromC];
        var cap = workBoard[m.toR][m.toC];
        workBoard[m.toR][m.toC] = mover;
        workBoard[m.fromR][m.fromC] = null;
        var val = alphaBeta(workBoard, depth - 1, -Infinity, Infinity, opp, side);
        workBoard[m.fromR][m.fromC] = mover;
        workBoard[m.toR][m.toC] = cap;
        scored.push({ move: m, score: val });
      }
      if (difficulty === "easy") return pickTopRandom(scored, 5);
      scored.sort(function (a, b) {
        return b.score - a.score;
      });
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      var label = move.pieceLabel || "棋子";
      return label + "(" + COL_LETTERS[move.fromC] + (move.fromR + 1) + "->" + COL_LETTERS[move.toC] + (move.toR + 1) + ")";
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未出招";
      return (
        "棋种：中国象棋（楚汉沙盘），第 " +
        state.moveCount +
        " 回合，残余子力 红" +
        state.scores.p1 +
        " : 黑" +
        state.scores.p2 +
        "。楼主执红走了【" +
        pStr +
        "】，你执黑应以【" +
        aStr +
        "】。" +
        (state.meta && state.meta.inCheck ? "当前正处于【将军】险境！" : "") +
        "状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "xiangqi",
      name: "楚汉沙盘",
      shortName: "中国象棋",
      subtitle: "楚河汉界 · 车马炮纵横九宫",
      badge: "经典国粹",
      boardMode: "xiangqi",
      cols: COLS,
      rows: ROWS,
      supportsPass: false,
      rewardBase: 24,
      rulesSummary: [
        "楼主执红先行，名士执黑后行；点击己方棋子后，点击高亮绿点落子或红环吃子。",
        "完整遵循蹩马腿、塞象眼、炮打隔山、将帅不可照面及严禁送将规则。",
        "将死对方帅/将或令对方无子可动（困毙）即为获胜。"
      ],
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 4. 九路围棋 · 方寸手谈 (9x9 Go)
  // =========================================================================
  var Go9Adapter = (function () {
    var SIZE = 9;
    var KOMI = 5.5;
    var DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function getGroupAndLiberties(board, startR, startC) {
      var color = board[startR][startC];
      if (color === 0) return { stones: [], liberties: new Set() };
      var visited = new Uint8Array(SIZE * SIZE);
      var queue = [{ r: startR, c: startC }];
      visited[startR * SIZE + startC] = 1;
      var stones = [];
      var liberties = new Set();

      while (queue.length > 0) {
        var cur = queue.pop();
        stones.push(cur);
        for (var d = 0; d < 4; d++) {
          var nr = cur.r + DIRS[d][0];
          var nc = cur.c + DIRS[d][1];
          if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
          var v = board[nr][nc];
          if (v === 0) {
            liberties.add(nr + "," + nc);
          } else if (v === color) {
            var idx = nr * SIZE + nc;
            if (!visited[idx]) {
              visited[idx] = 1;
              queue.push({ r: nr, c: nc });
            }
          }
        }
      }
      return { stones: stones, liberties: liberties };
    }

    function tryPlaceStone(board, r, c, side, koKey) {
      if (board[r][c] !== 0) return null;
      if (koKey && koKey === r + "," + c) return null;

      var next = clone2D(board);
      next[r][c] = side;
      var opp = side === 1 ? 2 : 1;
      var captured = [];

      // 先提周围无气敌子
      for (var d = 0; d < 4; d++) {
        var nr = r + DIRS[d][0];
        var nc = c + DIRS[d][1];
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (next[nr][nc] === opp) {
          var grp = getGroupAndLiberties(next, nr, nc);
          if (grp.liberties.size === 0) {
            for (var i = 0; i < grp.stones.length; i++) {
              next[grp.stones[i].r][grp.stones[i].c] = 0;
              captured.push(grp.stones[i]);
            }
          }
        }
      }

      // 再判断己方是否自杀
      var selfGrp = getGroupAndLiberties(next, r, c);
      if (selfGrp.liberties.size === 0) return null;

      // 单子提劫判定：只提 1 颗敌子且己方落子块仅 1 颗子且仅剩 1 气
      var nextKo = "";
      if (captured.length === 1 && selfGrp.stones.length === 1 && selfGrp.liberties.size === 1) {
        nextKo = captured[0].r + "," + captured[0].c;
      }

      return {
        board: next,
        captured: captured,
        nextKo: nextKo,
        selfLiberties: selfGrp.liberties.size
      };
    }

    function scoreTerritory(board) {
      var visited = new Uint8Array(SIZE * SIZE);
      var territoryMap = [];
      for (var rr = 0; rr < SIZE; rr++) territoryMap.push(new Array(SIZE).fill(0));

      var blackStones = 0;
      var whiteStones = 0;
      var blackTerr = 0;
      var whiteTerr = 0;

      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] === 1) {
            blackStones++;
            continue;
          }
          if (board[r][c] === 2) {
            whiteStones++;
            continue;
          }
          var idx = r * SIZE + c;
          if (visited[idx]) continue;

          var queue = [{ r: r, c: c }];
          visited[idx] = 1;
          var region = [];
          var touchesBlack = false;
          var touchesWhite = false;

          while (queue.length > 0) {
            var cur = queue.pop();
            region.push(cur);
            for (var d = 0; d < 4; d++) {
              var nr = cur.r + DIRS[d][0];
              var nc = cur.c + DIRS[d][1];
              if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
              var v = board[nr][nc];
              if (v === 1) touchesBlack = true;
              else if (v === 2) touchesWhite = true;
              else {
                var nIdx = nr * SIZE + nc;
                if (!visited[nIdx]) {
                  visited[nIdx] = 1;
                  queue.push({ r: nr, c: nc });
                }
              }
            }
          }

          var owner = 0;
          if (touchesBlack && !touchesWhite) {
            owner = 1;
            blackTerr += region.length;
          } else if (touchesWhite && !touchesBlack) {
            owner = 2;
            whiteTerr += region.length;
          }
          for (var i = 0; i < region.length; i++) {
            territoryMap[region[i].r][region[i].c] = owner;
          }
        }
      }

      var blackTotal = blackStones + blackTerr;
      var whiteTotal = whiteStones + whiteTerr + KOMI;
      return {
        blackStones: blackStones,
        whiteStones: whiteStones,
        blackTerritory: blackTerr,
        whiteTerritory: whiteTerr,
        blackScore: blackTotal,
        whiteScore: whiteTotal,
        territoryMap: territoryMap
      };
    }

    function createInitialState() {
      var board = [];
      for (var r = 0; r < SIZE; r++) board.push(new Array(SIZE).fill(0));
      return {
        gameId: "go9",
        board: board,
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 0, p2: 0 }, // 提子数
        meta: {
          koKey: "",
          consecutivePasses: 0,
          captures: { p1: 0, p2: 0 },
          territory: null,
          importantEvent: ""
        }
      };
    }

    function getLegalMoves(state, sideOverride) {
      if (state.status !== "playing") return [];
      var side = sideOverride || state.turn;
      var koKey = (state.meta && state.meta.koKey) || "";
      var moves = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (state.board[r][c] === 0 && tryPlaceStone(state.board, r, c, side, koKey)) {
            moves.push({ r: r, c: c });
          }
        }
      }
      moves.push({ pass: true });
      return moves;
    }

    function applyMove(state, move) {
      if (state.status !== "playing" || !move) return state;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var prevCaps = (state.meta && state.meta.captures) || { p1: 0, p2: 0 };

      if (move.pass) {
        var nextPasses = ((state.meta && state.meta.consecutivePasses) || 0) + 1;
        if (nextPasses >= 2) {
          var terr = scoreTerritory(state.board);
          var status = terr.blackScore > terr.whiteScore ? "player_win" : "ai_win";
          var winner = status === "player_win" ? 1 : 2;
          return {
            gameId: "go9",
            board: clone2D(state.board),
            turn: side,
            status: status,
            winner: winner,
            winningLine: null,
            moveCount: state.moveCount + 1,
            lastMove: { pass: true, side: side },
            scores: { p1: terr.blackScore, p2: terr.whiteScore },
            meta: {
              koKey: "",
              consecutivePasses: nextPasses,
              captures: prevCaps,
              territory: terr,
              importantEvent: "终局数子"
            }
          };
        }
        return {
          gameId: "go9",
          board: clone2D(state.board),
          turn: opp,
          status: "playing",
          winner: 0,
          winningLine: null,
          moveCount: state.moveCount + 1,
          lastMove: { pass: true, side: side },
          scores: state.scores,
          meta: {
            koKey: "",
            consecutivePasses: nextPasses,
            captures: prevCaps,
            territory: null,
            importantEvent: side === 1 ? "楼主虚着" : "名士虚着"
          }
        };
      }

      var res = tryPlaceStone(state.board, move.r, move.c, side, state.meta && state.meta.koKey);
      if (!res) return state;

      var nextCaps = {
        p1: prevCaps.p1 + (side === 1 ? res.captured.length : 0),
        p2: prevCaps.p2 + (side === 2 ? res.captured.length : 0)
      };

      return {
        gameId: "go9",
        board: res.board,
        turn: opp,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: state.moveCount + 1,
        lastMove: { r: move.r, c: move.c, side: side, capturedCount: res.captured.length },
        scores: nextCaps,
        meta: {
          koKey: res.nextKo,
          consecutivePasses: 0,
          captures: nextCaps,
          territory: null,
          importantEvent: res.captured.length > 0 ? "提子" + res.captured.length + "枚" : ""
        }
      };
    }

    function isOwnTrueEye(board, r, c, side) {
      for (var d = 0; d < 4; d++) {
        var nr = r + DIRS[d][0];
        var nc = c + DIRS[d][1];
        if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] !== side) {
          return false;
        }
      }
      var diagOpp = 0;
      var diagOff = 0;
      var diags = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (var i = 0; i < 4; i++) {
        var dr = r + diags[i][0];
        var dc = c + diags[i][1];
        if (dr < 0 || dr >= SIZE || dc < 0 || dc >= SIZE) diagOff++;
        else if (board[dr][dc] !== side) diagOpp++;
      }
      return diagOff > 0 ? diagOpp === 0 : diagOpp <= 1;
    }

    function computeAiMove(state, difficulty) {
      if (state.status !== "playing") return null;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var koKey = (state.meta && state.meta.koKey) || "";

      // 如果玩家刚虚着且白方点目已稳赢，则顺势虚着终局
      if (state.meta && state.meta.consecutivePasses === 1 && state.moveCount >= 18) {
        var curTerr = scoreTerritory(state.board);
        if (curTerr.whiteScore > curTerr.blackScore + 1) {
          return { pass: true };
        }
      }

      var scored = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (state.board[r][c] !== 0) continue;
          if (isOwnTrueEye(state.board, r, c, side)) continue; // 绝不自填真眼
          var sim = tryPlaceStone(state.board, r, c, side, koKey);
          if (!sim) continue;

          var score = 0;
          // 1. 提子高奖励
          score += sim.captured.length * 140;

          // 2. 避免落入虎口（只剩1气且没提子）
          if (sim.selfLiberties === 1 && sim.captured.length === 0) {
            score -= 95;
          } else {
            score += Math.min(sim.selfLiberties, 4) * 12;
          }

          // 3. 叫吃敌方 / 拯救己方打吃
          var adjOppAtari = 0;
          var savedSelf = 0;
          for (var d = 0; d < 4; d++) {
            var nr = r + DIRS[d][0];
            var nc = c + DIRS[d][1];
            if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
            if (state.board[nr][nc] === opp) {
              var beforeOpp = getGroupAndLiberties(state.board, nr, nc);
              var afterOpp = getGroupAndLiberties(sim.board, nr, nc);
              if (afterOpp.liberties.size === 1) adjOppAtari += beforeOpp.stones.length;
              else if (afterOpp.liberties.size < beforeOpp.liberties.size) score += 16;
            } else if (state.board[nr][nc] === side) {
              var beforeSelf = getGroupAndLiberties(state.board, nr, nc);
              if (beforeSelf.liberties.size === 1 && sim.selfLiberties >= 2) {
                savedSelf += beforeSelf.stones.length;
              }
            }
          }
          score += adjOppAtari * 58 + savedSelf * 90;

          // 4. 开局偏好三四线与星位，避免过早走一线
          var edgeDist = Math.min(r, SIZE - 1 - r, c, SIZE - 1 - c);
          if (edgeDist === 0) score -= 18;
          else if (edgeDist === 2 || edgeDist === 3) score += 16;
          if ((r === 2 || r === 6) && (c === 2 || c === 6)) score += 14;
          if (r === 4 && c === 4 && state.moveCount < 6) score += 18;

          // 5. hard 模式下做轻量终局领地增量评估
          if (difficulty === "hard" && state.moveCount >= 10) {
            var tBefore = scoreTerritory(state.board);
            var tAfter = scoreTerritory(sim.board);
            var diffDelta = (tAfter.whiteScore - tAfter.blackScore) - (tBefore.whiteScore - tBefore.blackScore);
            score += diffDelta * 14;
          }

          scored.push({ move: { r: r, c: c }, score: score });
        }
      }

      if (!scored.length) return { pass: true };
      scored.sort(function (a, b) {
        return b.score - a.score;
      });
      if (scored[0].score < -25 && state.moveCount >= 30) {
        return { pass: true };
      }
      if (difficulty === "easy") return pickTopRandom(scored, 6);
      if (difficulty === "normal") return pickTopRandom(scored, 2);
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      if (move.pass) return "虚着(Pass)";
      return COL_LETTERS[move.c] + (move.r + 1);
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未落子";
      return (
        "棋种：九路围棋（方寸手谈 9x9，白贴5.5目），第 " +
        state.moveCount +
        " 手。提子数 黑" +
        ((state.meta && state.meta.captures && state.meta.captures.p1) || 0) +
        " : 白" +
        ((state.meta && state.meta.captures && state.meta.captures.p2) || 0) +
        "。楼主执黑落【" +
        pStr +
        "】，你执白应【" +
        aStr +
        "】。状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "go9",
      name: "方寸手谈",
      shortName: "九路围棋",
      subtitle: "九路精弈 · 提子打劫点目定胜",
      badge: "风雅手谈",
      boardMode: "intersection",
      cols: SIZE,
      rows: SIZE,
      supportsPass: true,
      rewardBase: 22,
      rulesSummary: [
        "9×9 九路小盘，节奏明快；黑先白后，采用中国数子法（白棋贴 5.5 目）。",
        "棋块无气即被提走；严禁无提子自杀手与单子立刻反提的打劫禁手。",
        "双方连续点击「虚着」即自动点目，并在棋盘上标出黑白领地归属。"
      ],
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      scoreTerritory: scoreTerritory,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 5. 东汉斗兽棋 · 奇兽演武 (7x9 Jungle / Dou Shou Qi)
  // =========================================================================
  var JungleAdapter = (function () {
    var ROWS = 9;
    var COLS = 7;
    var RANK_LABELS = { 8: "象", 7: "狮", 6: "虎", 5: "豹", 4: "狼", 3: "狗", 2: "猫", 1: "鼠" };
    var RANK_VALUES = { 8: 880, 7: 780, 6: 660, 5: 440, 4: 340, 3: 260, 2: 180, 1: 420 };
    var DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function getTerrain(r, c) {
      if (r === 0 && c === 3) return "DEN_2";
      if (r === 8 && c === 3) return "DEN_1";
      if ((r === 0 && (c === 2 || c === 4)) || (r === 1 && c === 3)) return "TRAP_2";
      if ((r === 8 && (c === 2 || c === 4)) || (r === 7 && c === 3)) return "TRAP_1";
      if (r >= 3 && r <= 5 && ((c >= 1 && c <= 2) || (c >= 4 && c <= 5))) return "RIVER";
      return "LAND";
    }

    function makeBeast(side, rank) {
      return { side: side, rank: rank, label: RANK_LABELS[rank] };
    }

    function createInitialState() {
      var b = [];
      for (var r = 0; r < ROWS; r++) b.push(new Array(COLS).fill(null));

      // 名士上方 (side=2)
      b[0][0] = makeBeast(2, 7); // 狮
      b[0][6] = makeBeast(2, 6); // 虎
      b[1][1] = makeBeast(2, 3); // 狗
      b[1][5] = makeBeast(2, 2); // 猫
      b[2][0] = makeBeast(2, 1); // 鼠
      b[2][2] = makeBeast(2, 5); // 豹
      b[2][4] = makeBeast(2, 4); // 狼
      b[2][6] = makeBeast(2, 8); // 象

      // 楼主下方 (side=1)
      b[8][6] = makeBeast(1, 7);
      b[8][0] = makeBeast(1, 6);
      b[7][5] = makeBeast(1, 3);
      b[7][1] = makeBeast(1, 2);
      b[6][6] = makeBeast(1, 1);
      b[6][4] = makeBeast(1, 5);
      b[6][2] = makeBeast(1, 4);
      b[6][0] = makeBeast(1, 8);

      return {
        gameId: "jungle",
        board: b,
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 8, p2: 8 },
        meta: { importantEvent: "" }
      };
    }

    function canCapture(attacker, defender, fromR, fromC, toR, toC) {
      if (!defender) return true;
      if (attacker.side === defender.side) return false;
      var fromT = getTerrain(fromR, fromC);
      var toT = getTerrain(toR, toC);

      // 敌方进入己方陷阱，战力归零，任意己兽可吃
      var isInMyTrap =
        (attacker.side === 1 && toT === "TRAP_1") ||
        (attacker.side === 2 && toT === "TRAP_2");
      if (isInMyTrap) return true;

      // 河中鼠不能直接吃岸上兽，岸上兽也不能吃河中鼠
      if (fromT === "RIVER" && toT !== "RIVER") return false;
      if (fromT !== "RIVER" && toT === "RIVER") return false;

      // 鼠克象，象不能吃鼠
      if (attacker.rank === 1 && defender.rank === 8) return true;
      if (attacker.rank === 8 && defender.rank === 1) return false;
      return attacker.rank >= defender.rank;
    }

    function getLegalMovesForBoard(board, side) {
      var moves = [];
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = board[r][c];
          if (!p || p.side !== side) continue;
          for (var d = 0; d < 4; d++) {
            var dr = DIRS[d][0];
            var dc = DIRS[d][1];
            var nr = r + dr;
            var nc = c + dc;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;

            var t = getTerrain(nr, nc);
            // 不能进入自己兽穴
            if ((side === 1 && t === "DEN_1") || (side === 2 && t === "DEN_2")) continue;

            if (t === "RIVER") {
              if (p.rank === 1) {
                if (canCapture(p, board[nr][nc], r, c, nr, nc)) {
                  moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
                }
              } else if (p.rank === 6 || p.rank === 7) {
                // 狮虎跳河，检查河道中是否有老鼠阻挡
                var jr = nr;
                var jc = nc;
                var blockedByRat = false;
                while (jr >= 0 && jr < ROWS && jc >= 0 && jc < COLS && getTerrain(jr, jc) === "RIVER") {
                  if (board[jr][jc]) {
                    blockedByRat = true;
                    break;
                  }
                  jr += dr;
                  jc += dc;
                }
                if (!blockedByRat && jr >= 0 && jr < ROWS && jc >= 0 && jc < COLS) {
                  if (canCapture(p, board[jr][jc], r, c, jr, jc)) {
                    moves.push({ fromR: r, fromC: c, toR: jr, toC: jc, jumped: true });
                  }
                }
              }
            } else {
              if (canCapture(p, board[nr][nc], r, c, nr, nc)) {
                moves.push({ fromR: r, fromC: c, toR: nr, toC: nc });
              }
            }
          }
        }
      }
      return moves;
    }

    function countBeasts(board) {
      var p1 = 0;
      var p2 = 0;
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          if (board[r][c]) {
            if (board[r][c].side === 1) p1++;
            else p2++;
          }
        }
      }
      return { p1: p1, p2: p2 };
    }

    function getLegalMoves(state, sideOverride) {
      if (state.status !== "playing") return [];
      return getLegalMovesForBoard(state.board, sideOverride || state.turn);
    }

    function applyMove(state, move) {
      if (state.status !== "playing" || !move) return state;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var legal = getLegalMovesForBoard(state.board, side);
      var matched = null;
      for (var i = 0; i < legal.length; i++) {
        if (
          legal[i].fromR === move.fromR &&
          legal[i].fromC === move.fromC &&
          legal[i].toR === move.toR &&
          legal[i].toC === move.toC
        ) {
          matched = legal[i];
          break;
        }
      }
      if (!matched) return state;

      var nextBoard = clone2D(state.board);
      var mover = nextBoard[matched.fromR][matched.fromC];
      var captured = nextBoard[matched.toR][matched.toC];
      nextBoard[matched.toR][matched.toC] = mover;
      nextBoard[matched.fromR][matched.fromC] = null;

      var counts = countBeasts(nextBoard);
      var destT = getTerrain(matched.toR, matched.toC);
      var status = "playing";
      var winner = 0;

      if ((side === 1 && destT === "DEN_2") || (side === 2 && destT === "DEN_1")) {
        status = side === 1 ? "player_win" : "ai_win";
        winner = side;
      } else if (counts.p1 === 0) {
        status = "ai_win";
        winner = 2;
      } else if (counts.p2 === 0) {
        status = "player_win";
        winner = 1;
      } else if (getLegalMovesForBoard(nextBoard, opp).length === 0) {
        status = side === 1 ? "player_win" : "ai_win";
        winner = side;
      } else if (state.moveCount >= 160) {
        status = "draw";
      }

      var evt = "";
      if (winner) evt = "攻占兽穴";
      else if (mover.rank === 1 && captured && captured.rank === 8) evt = "以鼠制象";
      else if (matched.jumped) evt = mover.label + "跃河";
      else if (captured) evt = mover.label + "克" + captured.label;

      return {
        gameId: "jungle",
        board: nextBoard,
        turn: status === "playing" ? opp : side,
        status: status,
        winner: winner,
        winningLine: null,
        moveCount: state.moveCount + 1,
        lastMove: {
          fromR: matched.fromR,
          fromC: matched.fromC,
          toR: matched.toR,
          toC: matched.toC,
          side: side,
          pieceLabel: mover.label,
          capturedLabel: captured ? captured.label : "",
          jumped: !!matched.jumped
        },
        scores: counts,
        meta: { importantEvent: evt }
      };
    }

    function evalJungle(board, aiSide) {
      var score = 0;
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var p = board[r][c];
          if (!p) continue;
          var targetDenR = p.side === 1 ? 0 : 8;
          var distToDen = Math.abs(r - targetDenR) + Math.abs(c - 3);
          var val = RANK_VALUES[p.rank] + (12 - distToDen) * 18;
          if (distToDen <= 2) val += 140;
          score += p.side === aiSide ? val : -val;
        }
      }
      return score;
    }

    function alphaBeta(board, depth, alpha, beta, curSide, aiSide) {
      if (depth === 0) return evalJungle(board, aiSide);
      var moves = getLegalMovesForBoard(board, curSide);
      if (!moves.length) return curSide === aiSide ? -90000 : 90000;

      moves.sort(function (a, b) {
        var ca = board[a.toR][a.toC] ? RANK_VALUES[board[a.toR][a.toC].rank] : 0;
        var cb = board[b.toR][b.toC] ? RANK_VALUES[board[b.toR][b.toC].rank] : 0;
        return cb - ca;
      });

      var opp = curSide === 1 ? 2 : 1;
      if (curSide === aiSide) {
        var maxV = -Infinity;
        for (var i = 0; i < moves.length; i++) {
          var m = moves[i];
          var mover = board[m.fromR][m.fromC];
          var cap = board[m.toR][m.toC];
          var destT = getTerrain(m.toR, m.toC);
          if ((curSide === 2 && destT === "DEN_1") || (curSide === 1 && destT === "DEN_2")) {
            return 95000 + depth * 100;
          }
          board[m.toR][m.toC] = mover;
          board[m.fromR][m.fromC] = null;
          var v = alphaBeta(board, depth - 1, alpha, beta, opp, aiSide);
          board[m.fromR][m.fromC] = mover;
          board[m.toR][m.toC] = cap;
          if (v > maxV) maxV = v;
          if (v > alpha) alpha = v;
          if (beta <= alpha) break;
        }
        return maxV;
      } else {
        var minV = Infinity;
        for (var j = 0; j < moves.length; j++) {
          var m2 = moves[j];
          var mover2 = board[m2.fromR][m2.fromC];
          var cap2 = board[m2.toR][m2.toC];
          var destT2 = getTerrain(m2.toR, m2.toC);
          if ((curSide === 1 && destT2 === "DEN_2") || (curSide === 2 && destT2 === "DEN_1")) {
            return -95000 - depth * 100;
          }
          board[m2.toR][m2.toC] = mover2;
          board[m2.fromR][m2.fromC] = null;
          var v2 = alphaBeta(board, depth - 1, alpha, beta, opp, aiSide);
          board[m2.fromR][m2.fromC] = mover2;
          board[m2.toR][m2.toC] = cap2;
          if (v2 < minV) minV = v2;
          if (v2 < beta) beta = v2;
          if (beta <= alpha) break;
        }
        return minV;
      }
    }

    function computeAiMove(state, difficulty) {
      if (state.status !== "playing") return null;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var workBoard = clone2D(state.board);
      var moves = getLegalMovesForBoard(workBoard, side);
      if (!moves.length) return null;

      var depth = difficulty === "hard" ? 3 : difficulty === "normal" ? 2 : 1;
      var scored = [];
      for (var i = 0; i < moves.length; i++) {
        var m = moves[i];
        var mover = workBoard[m.fromR][m.fromC];
        var cap = workBoard[m.toR][m.toC];
        var destT = getTerrain(m.toR, m.toC);
        if ((side === 2 && destT === "DEN_1") || (side === 1 && destT === "DEN_2")) {
          return m;
        }
        workBoard[m.toR][m.toC] = mover;
        workBoard[m.fromR][m.fromC] = null;
        var val = alphaBeta(workBoard, depth - 1, -Infinity, Infinity, opp, side);
        workBoard[m.fromR][m.fromC] = mover;
        workBoard[m.toR][m.toC] = cap;
        scored.push({ move: m, score: val });
      }
      if (difficulty === "easy") return pickTopRandom(scored, 5);
      scored.sort(function (a, b) {
        return b.score - a.score;
      });
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      return (move.pieceLabel || "奇兽") + (move.jumped ? "跃河至" : "至") + COL_LETTERS[move.toC] + (move.toR + 1);
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未出招";
      return (
        "棋种：东汉斗兽棋（奇兽演武 7x9），残余奇兽 楼主" +
        state.scores.p1 +
        " : 你" +
        state.scores.p2 +
        "。楼主刚走【" +
        pStr +
        "】，你应以【" +
        aStr +
        "】。" +
        (state.meta && state.meta.importantEvent ? "亮点：" + state.meta.importantEvent + "。" : "") +
        "状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "jungle",
      name: "奇兽演武",
      shortName: "斗兽棋",
      subtitle: "象狮虎豹狼狗猫鼠 · 跃河破巢",
      badge: "奇谋趣弈",
      boardMode: "cell",
      cols: COLS,
      rows: ROWS,
      supportsPass: false,
      rewardBase: 20,
      rulesSummary: [
        "战力：象 > 狮 > 虎 > 豹 > 狼 > 狗 > 猫 > 鼠；但鼠可克象，象不可吃鼠。",
        "仅鼠可入河（河中不可直接吃岸上象）；狮、虎可纵横跃河，若河中有鼠则阻挡跳跃。",
        "敌兽落入己方陷阱时战力归零可被任意己兽吃掉；率先攻占敌方兽穴或全歼敌兽即胜。"
      ],
      getTerrain: getTerrain,
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 6. 井字棋 · 九宫连珠 (经典 3x3 Tic-Tac-Toe)
  // =========================================================================
  var TicTacToeAdapter = (function () {
    var SIZE = 3;
    var LINES = [
      [[0, 0], [0, 1], [0, 2]],
      [[1, 0], [1, 1], [1, 2]],
      [[2, 0], [2, 1], [2, 2]],
      [[0, 0], [1, 0], [2, 0]],
      [[0, 1], [1, 1], [2, 1]],
      [[0, 2], [1, 2], [2, 2]],
      [[0, 0], [1, 1], [2, 2]],
      [[0, 2], [1, 1], [2, 0]]
    ];

    function createInitialState() {
      return {
        gameId: "tictactoe",
        board: [
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 0]
        ],
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 0, p2: 0 },
        meta: {}
      };
    }

    function findWinLine(board) {
      for (var i = 0; i < LINES.length; i++) {
        var ln = LINES[i];
        var a = board[ln[0][0]][ln[0][1]];
        if (a !== 0 && a === board[ln[1][0]][ln[1][1]] && a === board[ln[2][0]][ln[2][1]]) {
          return {
            winner: a,
            line: [
              { r: ln[0][0], c: ln[0][1] },
              { r: ln[1][0], c: ln[1][1] },
              { r: ln[2][0], c: ln[2][1] }
            ]
          };
        }
      }
      return null;
    }

    function getLegalMoves(state) {
      if (state.status !== "playing") return [];
      var list = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (state.board[r][c] === 0) list.push({ r: r, c: c });
        }
      }
      return list;
    }

    function applyMove(state, move) {
      if (state.status !== "playing" || !move) return state;
      if (move.r < 0 || move.r >= SIZE || move.c < 0 || move.c >= SIZE || state.board[move.r][move.c] !== 0) {
        return state;
      }
      var side = state.turn;
      var nextBoard = clone2D(state.board);
      nextBoard[move.r][move.c] = side;
      var moveCount = state.moveCount + 1;
      var win = findWinLine(nextBoard);
      var status = "playing";
      var winner = 0;
      var winningLine = null;
      if (win) {
        status = win.winner === 1 ? "player_win" : "ai_win";
        winner = win.winner;
        winningLine = win.line;
      } else if (moveCount >= 9) {
        status = "draw";
      }

      return {
        gameId: "tictactoe",
        board: nextBoard,
        turn: status === "playing" ? (side === 1 ? 2 : 1) : side,
        status: status,
        winner: winner,
        winningLine: winningLine,
        moveCount: moveCount,
        lastMove: { r: move.r, c: move.c, side: side },
        scores: { p1: Math.ceil(moveCount / 2), p2: Math.floor(moveCount / 2) },
        meta: {
          importantEvent: win ? "三子连珠" : status === "draw" ? "九宫和局" : ""
        }
      };
    }

    function minimax(board, curSide, aiSide, depth) {
      var win = findWinLine(board);
      if (win) {
        return win.winner === aiSide ? 10 - depth : depth - 10;
      }
      var hasEmpty = false;
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] === 0) {
            hasEmpty = true;
            break;
          }
        }
        if (hasEmpty) break;
      }
      if (!hasEmpty) return 0;

      var opp = curSide === 1 ? 2 : 1;
      var best = curSide === aiSide ? -Infinity : Infinity;
      for (var r2 = 0; r2 < SIZE; r2++) {
        for (var c2 = 0; c2 < SIZE; c2++) {
          if (board[r2][c2] !== 0) continue;
          board[r2][c2] = curSide;
          var score = minimax(board, opp, aiSide, depth + 1);
          board[r2][c2] = 0;
          if (curSide === aiSide) {
            if (score > best) best = score;
          } else {
            if (score < best) best = score;
          }
        }
      }
      return best;
    }

    function computeAiMove(state, difficulty) {
      if (state.status !== "playing") return null;
      var legal = getLegalMoves(state);
      if (!legal.length) return null;

      if (difficulty === "easy" && Math.random() < 0.45) {
        return legal[Math.floor(Math.random() * legal.length)];
      }

      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var work = clone2D(state.board);
      var scored = [];
      for (var i = 0; i < legal.length; i++) {
        var m = legal[i];
        work[m.r][m.c] = side;
        var val = minimax(work, opp, side, 0);
        work[m.r][m.c] = 0;
        scored.push({ move: m, score: val });
      }
      scored.sort(function (a, b) {
        return b.score - a.score;
      });

      if (difficulty === "normal" && scored.length > 1 && scored[0].score < 8) {
        // 棋逢难度：不放过必胜/必防，但平稳局面略有变化
        var pool = scored.filter(function (item) {
          return scored[0].score - item.score <= 1;
        });
        return pool[Math.floor(Math.random() * pool.length)].move;
      }
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      var rowNames = ["上", "中", "下"];
      var colNames = ["左", "中", "右"];
      if (move.r === 1 && move.c === 1) return "天元中宫";
      return rowNames[move.r] + colNames[move.c] + "格";
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未落子";
      return (
        "棋种：经典 3x3 井字棋（九宫连珠），第 " +
        state.moveCount +
        " 手。楼主执墨圆落【" +
        pStr +
        "】，你执朱叉落【" +
        aStr +
        "】。状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "tictactoe",
      name: "九宫连珠",
      shortName: "井字棋",
      subtitle: "经典三路九宫 · 三十秒快棋斗嘴",
      badge: "轻快小弈",
      boardMode: "cell",
      cols: SIZE,
      rows: SIZE,
      supportsPass: false,
      rewardBase: 10,
      rulesSummary: [
        "经典 3×3 九宫格，楼主执墨玉圆印先行，名士执朱砂叉印后行。",
        "横、竖、斜任意方向率先连成三子即为获胜；落满九格未成线则和局。",
        "「国手」难度采用完整极小极大算法无懈可击，「初窥/棋逢」则更适合轻松过招。"
      ],
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 7. 汉代六博棋 · 六博争鱼 (7x7 规矩纹博局 + 24格闭环曲道 + 中央水池 + 六箸掷采)
  // =========================================================================
  var LiuboAdapter = (function () {
    var SIZE = 7;
    var WIN_SCORE = 6;

    // 7x7 外圈 24 格顺时针闭合曲道（索引 0..23）
    var TRACK = [
      { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }, { r: 0, c: 4 }, { r: 0, c: 5 }, { r: 0, c: 6 },
      { r: 1, c: 6 }, { r: 2, c: 6 }, { r: 3, c: 6 }, { r: 4, c: 6 }, { r: 5, c: 6 }, { r: 6, c: 6 },
      { r: 6, c: 5 }, { r: 6, c: 4 }, { r: 6, c: 3 }, { r: 6, c: 2 }, { r: 6, c: 1 }, { r: 6, c: 0 },
      { r: 5, c: 0 }, { r: 4, c: 0 }, { r: 3, c: 0 }, { r: 2, c: 0 }, { r: 1, c: 0 }
    ];
    var TRACK_LEN = TRACK.length; // 24
    var GATES = [3, 9, 15, 21]; // 四边 T 门津口（连通中央水池）
    var CORNERS = [0, 6, 12, 18]; // 四角规矩升变位
    var POND_POS = { r: 3, c: 3 };

    var STICK_TABLE = {
      6: { name: "卢采", steps: 6, extraTurn: true },
      5: { name: "雉采", steps: 5, extraTurn: false },
      4: { name: "塞采", steps: 4, extraTurn: false },
      3: { name: "白采", steps: 3, extraTurn: false },
      2: { name: "枭采", steps: 2, extraTurn: false },
      1: { name: "散采", steps: 1, extraTurn: false },
      0: { name: "全阴", steps: 4, extraTurn: false }
    };

    function getTrackIndex(r, c) {
      for (var i = 0; i < TRACK_LEN; i++) {
        if (TRACK[i].r === r && TRACK[i].c === c) return i;
      }
      return -1;
    }

    function isCornerIdx(idx) {
      return idx === 0 || idx === 6 || idx === 12 || idx === 18;
    }

    function clonePieces(pieces) {
      return pieces.map(function (p) {
        return Object.assign({}, p);
      });
    }

    function buildBoardFromPieces(pieces) {
      var b = [];
      for (var r = 0; r < SIZE; r++) b.push(new Array(SIZE).fill(null));
      for (var i = 0; i < pieces.length; i++) {
        var p = pieces[i];
        if (p.zone === "pond") {
          b[POND_POS.r][POND_POS.c] = p;
        } else if (p.zone === "track" && p.idx >= 0 && p.idx < TRACK_LEN) {
          var pt = TRACK[p.idx];
          b[pt.r][pt.c] = p;
        }
      }
      return b;
    }

    function createInitialState() {
      var pieces = [
        // 楼主 (side=1, 下方起势)：1枭 + 2散在盘面，3散待入营
        { id: "p1_owl", side: 1, role: "owl", zone: "track", idx: 15, hasFish: false },
        { id: "p1_s1", side: 1, role: "pawn", zone: "track", idx: 14, hasFish: false },
        { id: "p1_s2", side: 1, role: "pawn", zone: "track", idx: 16, hasFish: false },
        { id: "p1_s3", side: 1, role: "pawn", zone: "reserve", idx: -1, hasFish: false },
        { id: "p1_s4", side: 1, role: "pawn", zone: "reserve", idx: -1, hasFish: false },
        { id: "p1_s5", side: 1, role: "pawn", zone: "reserve", idx: -1, hasFish: false },

        // 名士 (side=2, 上方起势)：1枭 + 2散在盘面，3散待入营
        { id: "p2_owl", side: 2, role: "owl", zone: "track", idx: 3, hasFish: false },
        { id: "p2_s1", side: 2, role: "pawn", zone: "track", idx: 2, hasFish: false },
        { id: "p2_s2", side: 2, role: "pawn", zone: "track", idx: 4, hasFish: false },
        { id: "p2_s3", side: 2, role: "pawn", zone: "reserve", idx: -1, hasFish: false },
        { id: "p2_s4", side: 2, role: "pawn", zone: "reserve", idx: -1, hasFish: false },
        { id: "p2_s5", side: 2, role: "pawn", zone: "reserve", idx: -1, hasFish: false }
      ];

      return {
        gameId: "liubo",
        board: buildBoardFromPieces(pieces),
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 0, p2: 0 }, // 博筹（率先集齐6筹胜）
        meta: {
          pieces: pieces,
          pondFish: 2,
          dice: null, // 未掷箸为 null；掷箸后为 { sticks, whites, name, steps, extraTurn }
          importantEvent: ""
        }
      };
    }

    function rollSticks(state, forcedWhites) {
      if (!state || state.status !== "playing") return state;
      var sticks = [];
      var whites = 0;
      if (typeof forcedWhites === "number" && forcedWhites >= 0 && forcedWhites <= 6) {
        whites = forcedWhites;
        for (var k = 0; k < 6; k++) sticks.push(k < whites ? 1 : 0);
      } else {
        for (var i = 0; i < 6; i++) {
          var v = Math.random() < 0.5 ? 1 : 0;
          sticks.push(v);
          whites += v;
        }
      }
      var info = STICK_TABLE[whites] || STICK_TABLE[3];
      var nextMeta = Object.assign({}, state.meta, {
        pieces: clonePieces(state.meta.pieces),
        dice: {
          sticks: sticks,
          whites: whites,
          name: info.name,
          steps: info.steps,
          extraTurn: info.extraTurn
        },
        importantEvent: info.extraTurn ? "卢采大喝采" : ""
      });
      return Object.assign({}, state, { meta: nextMeta });
    }

    function findPieceAtTrack(pieces, idx) {
      for (var i = 0; i < pieces.length; i++) {
        if (pieces[i].zone === "track" && pieces[i].idx === idx) return pieces[i];
      }
      return null;
    }

    function findPieceAtPond(pieces) {
      for (var i = 0; i < pieces.length; i++) {
        if (pieces[i].zone === "pond") return pieces[i];
      }
      return null;
    }

    function getLegalMoves(state, sideOverride) {
      if (!state || state.status !== "playing") return [];
      var dice = state.meta && state.meta.dice;
      if (!dice || !dice.steps) return [];
      var steps = dice.steps;
      var side = sideOverride || state.turn;
      var pieces = (state.meta && state.meta.pieces) || [];
      var moves = [];

      // 1. 场上棋子移动
      for (var i = 0; i < pieces.length; i++) {
        var p = pieces[i];
        if (p.side !== side) continue;

        if (p.zone === "track") {
          var fromPt = TRACK[p.idx];
          // 顺时针前进
          var cwIdx = (p.idx + steps) % TRACK_LEN;
          var cwOcc = findPieceAtTrack(pieces, cwIdx);
          if (!cwOcc || cwOcc.side !== side) {
            moves.push({
              pieceId: p.id,
              fromR: fromPt.r,
              fromC: fromPt.c,
              toR: TRACK[cwIdx].r,
              toC: TRACK[cwIdx].c,
              toZone: "track",
              toIdx: cwIdx
            });
          }

          // 枭棋额外支持：逆时针移动 + 入水牵鱼
          if (p.role === "owl") {
            var ccwIdx = (p.idx - steps + TRACK_LEN * 2) % TRACK_LEN;
            if (ccwIdx !== cwIdx) {
              var ccwOcc = findPieceAtTrack(pieces, ccwIdx);
              if (!ccwOcc || ccwOcc.side !== side) {
                moves.push({
                  pieceId: p.id,
                  fromR: fromPt.r,
                  fromC: fromPt.c,
                  toR: TRACK[ccwIdx].r,
                  toC: TRACK[ccwIdx].c,
                  toZone: "track",
                  toIdx: ccwIdx
                });
              }
            }

            // 若步数足够经过或到达任一 T 门津口，则可跃入中央水池牵鱼
            var minDistToGate = 99;
            for (var g = 0; g < GATES.length; g++) {
              var d1 = Math.abs(p.idx - GATES[g]);
              var dist = Math.min(d1, TRACK_LEN - d1);
              if (dist < minDistToGate) minDistToGate = dist;
            }
            if (minDistToGate <= steps) {
              var pondOcc = findPieceAtPond(pieces);
              if (!pondOcc || pondOcc.side !== side) {
                moves.push({
                  pieceId: p.id,
                  fromR: fromPt.r,
                  fromC: fromPt.c,
                  toR: POND_POS.r,
                  toC: POND_POS.c,
                  toZone: "pond",
                  toIdx: -1
                });
              }
            }
          }
        } else if (p.zone === "pond") {
          // 枭棋从中央水池经任意 T 门出池，走剩余 (steps - 1) 步
          var rem = Math.max(0, steps - 1);
          var seenOut = {};
          for (var g2 = 0; g2 < GATES.length; g2++) {
            var outCandidates = rem === 0 ? [GATES[g2]] : [(GATES[g2] + rem) % TRACK_LEN, (GATES[g2] - rem + TRACK_LEN) % TRACK_LEN];
            for (var oc = 0; oc < outCandidates.length; oc++) {
              var targetIdx = outCandidates[oc];
              if (seenOut[targetIdx]) continue;
              seenOut[targetIdx] = true;
              var occ = findPieceAtTrack(pieces, targetIdx);
              if (!occ || occ.side !== side) {
                moves.push({
                  pieceId: p.id,
                  fromR: POND_POS.r,
                  fromC: POND_POS.c,
                  toR: TRACK[targetIdx].r,
                  toC: TRACK[targetIdx].c,
                  toZone: "track",
                  toIdx: targetIdx
                });
              }
            }
          }
        }
      }

      // 2. 营中待命散棋入局（取第一枚待命散棋）
      var reservePawn = pieces.find(function (p) {
        return p.side === side && p.zone === "reserve";
      });
      if (reservePawn) {
        var homeGate = side === 1 ? 15 : 3;
        var deployIdx = (homeGate + steps) % TRACK_LEN;
        var dOcc = findPieceAtTrack(pieces, deployIdx);
        if (!dOcc || dOcc.side !== side) {
          moves.push({
            pieceId: reservePawn.id,
            deploy: true,
            fromR: -1,
            fromC: -1,
            toR: TRACK[deployIdx].r,
            toC: TRACK[deployIdx].c,
            toZone: "track",
            toIdx: deployIdx
          });
        }
      }

      return moves;
    }

    function applyMove(state, move) {
      if (!state || state.status !== "playing" || !move) return state;
      var dice = state.meta && state.meta.dice;
      if (!dice) return state;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;

      var legal = getLegalMoves(state, side);
      var matched = legal.find(function (m) {
        return m.pieceId === move.pieceId && m.toZone === move.toZone && m.toIdx === move.toIdx;
      });
      if (!matched) return state;

      var pieces = clonePieces(state.meta.pieces);
      var mover = pieces.find(function (p) {
        return p.id === matched.pieceId;
      });
      if (!mover) return state;

      var pondFish = state.meta.pondFish;
      var scores = { p1: state.scores.p1, p2: state.scores.p2 };
      var scoreKey = side === 1 ? "p1" : "p2";
      var eventParts = [];
      var capturedLabel = "";

      // 检查落点是否有敌子
      var victim =
        matched.toZone === "pond"
          ? findPieceAtPond(pieces)
          : findPieceAtTrack(pieces, matched.toIdx);
      if (victim && victim.side !== side) {
        victim.zone = "captured";
        victim.idx = -1;
        if (victim.role === "owl") {
          capturedLabel = victim.hasFish ? "衔鱼枭" : "枭";
          if (victim.hasFish) {
            scores[scoreKey] += 3;
            victim.hasFish = false;
            pondFish = Math.min(2, pondFish + 1);
            eventParts.push("翻鱼夺筹+3");
          } else {
            scores[scoreKey] += 2;
            eventParts.push("杀枭+2筹");
          }
        } else {
          capturedLabel = "散";
          scores[scoreKey] += 1;
          eventParts.push("杀散+1筹");
        }
      }

      // 执行移动
      mover.zone = matched.toZone;
      mover.idx = matched.toIdx;

      // 牵鱼判定
      if (mover.zone === "pond" && mover.role === "owl" && pondFish > 0 && !mover.hasFish) {
        pondFish -= 1;
        mover.hasFish = true;
        scores[scoreKey] += 2;
        eventParts.push("入水牵鱼+2筹");
      }

      // 散棋踩中规矩四角或大采升变枭（每方场上最多 2 枚枭）
      var ownOwls = pieces.filter(function (p) {
        return p.side === side && p.role === "owl" && p.zone !== "captured";
      }).length;
      if (mover.role === "pawn" && mover.zone === "track" && isCornerIdx(mover.idx) && ownOwls < 2) {
        mover.role = "owl";
        eventParts.push("散变枭棋");
      }

      // 胜负判定
      var oppAlive = pieces.filter(function (p) {
        return p.side === opp && p.zone !== "captured";
      }).length;
      var status = "playing";
      var winner = 0;
      if (scores.p1 >= WIN_SCORE) {
        status = "player_win";
        winner = 1;
      } else if (scores.p2 >= WIN_SCORE) {
        status = "ai_win";
        winner = 2;
      } else if (oppAlive === 0) {
        status = side === 1 ? "player_win" : "ai_win";
        winner = side;
      } else if (state.moveCount + 1 >= 80) {
        if (scores.p1 > scores.p2) {
          status = "player_win";
          winner = 1;
        } else if (scores.p2 > scores.p1) {
          status = "ai_win";
          winner = 2;
        } else {
          status = "draw";
        }
      }

      var keepTurn = status === "playing" && dice.extraTurn;
      if (keepTurn) eventParts.push("卢采再掷");

      return {
        gameId: "liubo",
        board: buildBoardFromPieces(pieces),
        turn: status === "playing" ? (keepTurn ? side : opp) : side,
        status: status,
        winner: winner,
        winningLine: null,
        moveCount: state.moveCount + 1,
        lastMove: {
          pieceId: mover.id,
          pieceLabel: mover.role === "owl" ? "枭" : "散",
          fromR: matched.fromR,
          fromC: matched.fromC,
          toR: matched.toR,
          toC: matched.toC,
          toZone: matched.toZone,
          deploy: !!matched.deploy,
          capturedLabel: capturedLabel,
          diceName: dice.name,
          diceSteps: dice.steps,
          side: side
        },
        scores: scores,
        meta: {
          pieces: pieces,
          pondFish: pondFish,
          dice: null, // 落子后清空，等待下一手掷箸
          lastDice: dice,
          importantEvent: eventParts.join(" · ")
        }
      };
    }

    function skipTurnAfterDeadRoll(state) {
      if (!state || state.status !== "playing") return state;
      return Object.assign({}, state, {
        turn: state.turn === 1 ? 2 : 1,
        meta: Object.assign({}, state.meta, {
          dice: null,
          importantEvent: "此采无路可通，换手再战"
        })
      });
    }

    function computeAiMove(state, difficulty) {
      if (!state || state.status !== "playing") return null;
      var workState = state.meta && state.meta.dice ? state : rollSticks(state);
      var legal = getLegalMoves(workState, workState.turn);
      if (!legal.length) return null;

      var pieces = workState.meta.pieces;
      var side = workState.turn;
      var scored = legal.map(function (m) {
        var score = 0;
        var mover = pieces.find(function (p) {
          return p.id === m.pieceId;
        });
        var victim = m.toZone === "pond" ? findPieceAtPond(pieces) : findPieceAtTrack(pieces, m.toIdx);

        // 1. 翻鱼/杀枭最高优先级
        if (victim && victim.side !== side) {
          if (victim.role === "owl") score += victim.hasFish ? 340 : 230;
          else score += 110;
        }
        // 2. 枭入水牵鱼极高优先级
        if (m.toZone === "pond" && workState.meta.pondFish > 0 && mover && !mover.hasFish) {
          score += 240;
        }
        // 3. 散棋踩规矩角升变枭
        if (mover && mover.role === "pawn" && m.toZone === "track" && isCornerIdx(m.toIdx)) {
          score += 130;
        }
        // 4. 枭靠近津口准备牵鱼
        if (mover && mover.role === "owl" && m.toZone === "track" && !mover.hasFish && workState.meta.pondFish > 0) {
          var minD = 99;
          for (var g = 0; g < GATES.length; g++) {
            var d = Math.abs(m.toIdx - GATES[g]);
            minD = Math.min(minD, Math.min(d, TRACK_LEN - d));
          }
          score += (6 - Math.min(6, minD)) * 12;
        }
        // 5. 派散入局保持兵力
        if (m.deploy) score += 45;
        return { move: m, score: score + Math.random() * 6 };
      });

      if (difficulty === "easy") return pickTopRandom(scored, 4);
      if (difficulty === "normal") return pickTopRandom(scored, 2);
      scored.sort(function (a, b) {
        return b.score - a.score;
      });
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      var prefix = move.diceName ? move.diceName + "·" : "";
      if (move.toZone === "pond") return prefix + "枭入水池牵鱼";
      if (move.deploy) return prefix + "派散入局";
      return prefix + (move.pieceLabel || "博子") + "行至" + COL_LETTERS[move.toC] + (move.toR + 1);
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未掷箸";
      return (
        "棋种：汉代六博棋（规矩博局，先集6筹胜），当前博筹 楼主" +
        state.scores.p1 +
        " : 你" +
        state.scores.p2 +
        "，池中尚余游鱼" +
        (state.meta ? state.meta.pondFish : 0) +
        "尾。楼主走了【" +
        pStr +
        "】，你走了【" +
        aStr +
        "】。" +
        (state.meta && state.meta.importantEvent ? "高光：" + state.meta.importantEvent + "。" : "") +
        "状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "liubo",
      name: "六博争鱼",
      shortName: "六博棋",
      subtitle: "汉代规矩博局 · 掷箸喝采牵鱼翻鱼",
      badge: "东汉国戏",
      boardMode: "liubo",
      cols: SIZE,
      rows: SIZE,
      supportsPass: false,
      requiresDice: true,
      rewardBase: 22,
      TRACK: TRACK,
      GATES: GATES,
      CORNERS: CORNERS,
      POND_POS: POND_POS,
      rulesSummary: [
        "每回合先点击「掷箸」投出 6 根竹箸得步数（6白为卢采可再掷一次，全阴记4步）。",
        "散棋沿外圈顺时针行进，杀散得1筹，踏中四角规矩位可翻身升变为「枭棋」。",
        "枭棋可双向游走，步数可及四边津口时能跃入中央水池「牵鱼」（+2筹）；截杀敌枭得2筹，截杀衔鱼敌枭触发「翻鱼夺筹」（+3筹）！先集齐 6 筹即胜。"
      ],
      createInitialState: createInitialState,
      rollSticks: rollSticks,
      skipTurnAfterDeadRoll: skipTurnAfterDeadRoll,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 8. 汉代格五 · 塞戏围杀 (5x5 四道交正 + 平步/跃格 + 夹格/困格双重提子)
  // =========================================================================
  var GewuAdapter = (function () {
    var SIZE = 5;
    var DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

    function createInitialState() {
      var b = [];
      for (var r = 0; r < SIZE; r++) b.push(new Array(SIZE).fill(0));
      for (var c = 0; c < SIZE; c++) {
        b[0][c] = 2; // 名士青墨 5 子
        b[4][c] = 1; // 楼主朱砂 5 子
      }
      return {
        gameId: "gewu",
        board: b,
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 5, p2: 5 },
        meta: { importantEvent: "" }
      };
    }

    function countStones(board) {
      var p1 = 0;
      var p2 = 0;
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] === 1) p1++;
          else if (board[r][c] === 2) p2++;
        }
      }
      return { p1: p1, p2: p2 };
    }

    function getMovesForPiece(board, r, c) {
      var moves = [];
      for (var d = 0; d < 4; d++) {
        var dr = DIRS[d][0];
        var dc = DIRS[d][1];
        var nr = r + dr;
        var nc = c + dc;
        if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
        if (board[nr][nc] === 0) {
          moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, jumped: false });
        } else {
          // 跃格：跳过紧邻一子落至直线后一空位
          var jr = r + dr * 2;
          var jc = c + dc * 2;
          if (jr >= 0 && jr < SIZE && jc >= 0 && jc < SIZE && board[jr][jc] === 0) {
            moves.push({ fromR: r, fromC: c, toR: jr, toC: jc, jumped: true });
          }
        }
      }
      return moves;
    }

    function getLegalMovesForBoard(board, side) {
      var list = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] === side) {
            var pm = getMovesForPiece(board, r, c);
            for (var i = 0; i < pm.length; i++) list.push(pm[i]);
          }
        }
      }
      return list;
    }

    function applyMoveOnBoard(board, move, side) {
      var opp = side === 1 ? 2 : 1;
      var next = clone2D(board);
      next[move.toR][move.toC] = side;
      next[move.fromR][move.fromC] = 0;

      var sandwiched = 0;
      var trapped = 0;

      // 1. 夹格（己-敌-己直线夹杀）
      for (var d = 0; d < 4; d++) {
        var dr = DIRS[d][0];
        var dc = DIRS[d][1];
        var mr = move.toR + dr;
        var mc = move.toC + dc;
        var fr = move.toR + dr * 2;
        var fc = move.toC + dc * 2;
        if (
          mr >= 0 && mr < SIZE && mc >= 0 && mc < SIZE &&
          fr >= 0 && fr < SIZE && fc >= 0 && fc < SIZE &&
          next[mr][mc] === opp && next[fr][fc] === side
        ) {
          next[mr][mc] = 0;
          sandwiched++;
        }
      }

      // 2. 困格（敌子四面皆堵无路可走）
      var toRemove = [];
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (next[r][c] === opp && getMovesForPiece(next, r, c).length === 0) {
            toRemove.push({ r: r, c: c });
          }
        }
      }
      for (var k = 0; k < toRemove.length; k++) {
        next[toRemove[k].r][toRemove[k].c] = 0;
        trapped++;
      }

      return { board: next, sandwiched: sandwiched, trapped: trapped };
    }

    function getLegalMoves(state, sideOverride) {
      if (!state || state.status !== "playing") return [];
      return getLegalMovesForBoard(state.board, sideOverride || state.turn);
    }

    function applyMove(state, move) {
      if (!state || state.status !== "playing" || !move) return state;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var legal = getLegalMovesForBoard(state.board, side);
      var matched = legal.find(function (m) {
        return m.fromR === move.fromR && m.fromC === move.fromC && m.toR === move.toR && m.toC === move.toC;
      });
      if (!matched) return state;

      var res = applyMoveOnBoard(state.board, matched, side);
      var counts = countStones(res.board);
      var oppMoves = getLegalMovesForBoard(res.board, opp);

      var status = "playing";
      var winner = 0;
      if (counts.p2 <= 2 || (side === 1 && oppMoves.length === 0)) {
        status = "player_win";
        winner = 1;
      } else if (counts.p1 <= 2 || (side === 2 && oppMoves.length === 0)) {
        status = "ai_win";
        winner = 2;
      } else if (state.moveCount + 1 >= 80) {
        if (counts.p1 > counts.p2) {
          status = "player_win";
          winner = 1;
        } else if (counts.p2 > counts.p1) {
          status = "ai_win";
          winner = 2;
        } else {
          status = "draw";
        }
      }

      var evt = "";
      if (res.sandwiched > 0 && res.trapped > 0) evt = "夹困双杀";
      else if (res.sandwiched > 0) evt = "夹格提子" + res.sandwiched;
      else if (res.trapped > 0) evt = "困格绝杀" + res.trapped;

      return {
        gameId: "gewu",
        board: res.board,
        turn: status === "playing" ? opp : side,
        status: status,
        winner: winner,
        winningLine: null,
        moveCount: state.moveCount + 1,
        lastMove: {
          fromR: matched.fromR,
          fromC: matched.fromC,
          toR: matched.toR,
          toC: matched.toC,
          jumped: matched.jumped,
          capturedCount: res.sandwiched + res.trapped,
          side: side
        },
        scores: counts,
        meta: { importantEvent: evt }
      };
    }

    function evalGewu(board, aiSide) {
      var opp = aiSide === 1 ? 2 : 1;
      var counts = countStones(board);
      var aiCnt = aiSide === 2 ? counts.p2 : counts.p1;
      var oppCnt = aiSide === 2 ? counts.p1 : counts.p2;
      if (oppCnt <= 2) return 50000;
      if (aiCnt <= 2) return -50000;

      var aiMob = getLegalMovesForBoard(board, aiSide).length;
      var oppMob = getLegalMovesForBoard(board, opp).length;
      var center = 0;
      for (var r = 0; r < SIZE; r++) {
        for (var c = 0; c < SIZE; c++) {
          if (board[r][c] === 0) continue;
          var bonus = 4 - Math.abs(r - 2) - Math.abs(c - 2);
          center += board[r][c] === aiSide ? bonus * 7 : -bonus * 7;
        }
      }
      return (aiCnt - oppCnt) * 320 + (aiMob - oppMob) * 22 + center;
    }

    function alphaBeta(board, depth, alpha, beta, curSide, aiSide) {
      var counts = countStones(board);
      if (counts.p1 <= 2 || counts.p2 <= 2 || depth === 0) {
        return evalGewu(board, aiSide);
      }
      var moves = getLegalMovesForBoard(board, curSide);
      if (!moves.length) return curSide === aiSide ? -50000 : 50000;

      var opp = curSide === 1 ? 2 : 1;
      if (curSide === aiSide) {
        var maxV = -Infinity;
        for (var i = 0; i < moves.length; i++) {
          var next = applyMoveOnBoard(board, moves[i], curSide).board;
          var v = alphaBeta(next, depth - 1, alpha, beta, opp, aiSide);
          if (v > maxV) maxV = v;
          if (v > alpha) alpha = v;
          if (beta <= alpha) break;
        }
        return maxV;
      } else {
        var minV = Infinity;
        for (var j = 0; j < moves.length; j++) {
          var next2 = applyMoveOnBoard(board, moves[j], curSide).board;
          var v2 = alphaBeta(next2, depth - 1, alpha, beta, opp, aiSide);
          if (v2 < minV) minV = v2;
          if (v2 < beta) beta = v2;
          if (beta <= alpha) break;
        }
        return minV;
      }
    }

    function computeAiMove(state, difficulty) {
      if (!state || state.status !== "playing") return null;
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var moves = getLegalMovesForBoard(state.board, side);
      if (!moves.length) return null;

      var depth = difficulty === "hard" ? 3 : difficulty === "normal" ? 2 : 1;
      var scored = [];
      for (var i = 0; i < moves.length; i++) {
        var res = applyMoveOnBoard(state.board, moves[i], side);
        var v = alphaBeta(res.board, depth - 1, -Infinity, Infinity, opp, side);
        scored.push({ move: moves[i], score: v + (res.sandwiched + res.trapped) * 80 });
      }
      if (difficulty === "easy") return pickTopRandom(scored, 4);
      scored.sort(function (a, b) {
        return b.score - a.score;
      });
      return scored[0].move;
    }

    function formatMoveLabel(move) {
      if (!move) return "开局";
      return (move.jumped ? "跃格至" : "移至") + COL_LETTERS[move.toC] + (move.toR + 1);
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未落子";
      return (
        "棋种：汉代格五（塞戏 5x5 四道交正，双方各5子，先格杀敌3子胜）。当前残子 楼主" +
        state.scores.p1 +
        " : 你" +
        state.scores.p2 +
        "。楼主走了【" +
        pStr +
        "】，你应以【" +
        aStr +
        "】。" +
        (state.meta && state.meta.importantEvent ? "亮点：" + state.meta.importantEvent + "。" : "") +
        "状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "gewu",
      name: "塞戏格五",
      shortName: "格五",
      subtitle: "四道交正五子局 · 夹格困绝拼纯谋",
      badge: "汉代智弈",
      boardMode: "intersection",
      cols: SIZE,
      rows: SIZE,
      supportsPass: false,
      rewardBase: 20,
      rulesSummary: [
        "汉代吾丘寿王绝技，剔除掷骰运气、纯拼算力；双方各执 5 子对列于 5×5 四道交正局。",
        "每步可沿线平走 1 格，或跨过紧邻 1 子直线「跃格」至后方空位。",
        "用两子在直线上夹住敌子触发「夹格」，或将敌子四面封死触发「困格」立刻提子；先格杀对方 3 子即胜。"
      ],
      createInitialState: createInitialState,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  // =========================================================================
  // 9. 汉魏弹棋 · 丰腹高隆 (360x360 2D 刚体弹性碰撞 + 中央高隆坡面重力场)
  // =========================================================================
  var TanqiAdapter = (function () {
    var WORLD = 360;
    var CENTER = 180;
    var PIECE_R = 16;
    var HILL_R = 96;
    var HILL_DEADZONE = 8;
    var HILL_ACCEL = 0.085;
    var FRICTION = 0.985;
    var RESTITUTION = 0.88;
    var MAX_SPEED = 14.5;
    var SUBSTEPS = 4;
    var MAX_FRAMES = 240;

    function cloneStones(stones) {
      return stones.map(function (s) {
        return Object.assign({}, s);
      });
    }

    function countAlive(stones) {
      var p1 = 0;
      var p2 = 0;
      for (var i = 0; i < stones.length; i++) {
        if (!stones[i].alive) continue;
        if (stones[i].side === 1) p1++;
        else p2++;
      }
      return { p1: p1, p2: p2 };
    }

    function createInitialState() {
      var xs = [50, 102, 154, 206, 258, 310];
      var stones = [];
      for (var i = 0; i < 6; i++) {
        stones.push({ id: "p1_" + i, side: 1, x: xs[i], y: 312, vx: 0, vy: 0, alive: true });
        stones.push({ id: "p2_" + i, side: 2, x: xs[i], y: 48, vx: 0, vy: 0, alive: true });
      }
      return {
        gameId: "tanqi",
        board: [],
        turn: 1,
        status: "playing",
        winner: 0,
        winningLine: null,
        moveCount: 0,
        lastMove: null,
        scores: { p1: 6, p2: 6 },
        meta: {
          stones: stones,
          isSimulating: false,
          simFrames: 0,
          shotEliminated: { p1: 0, p2: 0 },
          shooterSide: 1,
          importantEvent: ""
        }
      };
    }

    function launchShot(state, shot) {
      if (!state || state.status !== "playing" || !shot) return state;
      var stones = cloneStones(state.meta.stones);
      var target = stones.find(function (s) {
        return s.id === shot.stoneId && s.alive && s.side === state.turn;
      });
      if (!target) return state;

      var spd = Math.hypot(shot.vx, shot.vy);
      if (spd < 0.8) return state;
      var scale = spd > MAX_SPEED ? MAX_SPEED / spd : 1;
      target.vx = shot.vx * scale;
      target.vy = shot.vy * scale;

      return Object.assign({}, state, {
        meta: Object.assign({}, state.meta, {
          stones: stones,
          isSimulating: true,
          simFrames: 0,
          shotEliminated: { p1: 0, p2: 0 },
          shooterSide: state.turn,
          importantEvent: ""
        })
      });
    }

    function stepPhysics(state) {
      if (!state || !state.meta || !state.meta.isSimulating) {
        return { state: state, collided: false, knockedOut: false, settled: true };
      }
      var stones = cloneStones(state.meta.stones);
      var elim = Object.assign({}, state.meta.shotEliminated || { p1: 0, p2: 0 });
      var collided = false;
      var knockedOut = false;

      for (var sub = 0; sub < SUBSTEPS; sub++) {
        // 1. 坡面重力 + 位置积分
        for (var i = 0; i < stones.length; i++) {
          var s = stones[i];
          if (!s.alive) continue;
          var dxC = s.x - CENTER;
          var dyC = s.y - CENTER;
          var dC = Math.hypot(dxC, dyC);
          if (dC > HILL_DEADZONE && dC < HILL_R) {
            var push = (HILL_ACCEL * Math.sin((Math.PI * dC) / HILL_R)) / SUBSTEPS;
            s.vx += (dxC / dC) * push;
            s.vy += (dyC / dC) * push;
          }
          s.x += s.vx / SUBSTEPS;
          s.y += s.vy / SUBSTEPS;
        }

        // 2. 圆形弹性碰撞与防粘连分离
        var minDist = PIECE_R * 2;
        for (var a = 0; a < stones.length; a++) {
          var sa = stones[a];
          if (!sa.alive) continue;
          for (var b = a + 1; b < stones.length; b++) {
            var sb = stones[b];
            if (!sb.alive) continue;
            var dx = sb.x - sa.x;
            var dy = sb.y - sa.y;
            var dist = Math.hypot(dx, dy);
            if (dist > 0.0001 && dist < minDist) {
              var nx = dx / dist;
              var ny = dy / dist;
              var overlap = (minDist - dist) * 0.51;
              sa.x -= nx * overlap;
              sa.y -= ny * overlap;
              sb.x += nx * overlap;
              sb.y += ny * overlap;

              var rvx = sb.vx - sa.vx;
              var rvy = sb.vy - sa.vy;
              var velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < 0) {
                var impulse = (-(1 + RESTITUTION) * velAlongNormal) / 2;
                sa.vx -= impulse * nx;
                sa.vy -= impulse * ny;
                sb.vx += impulse * nx;
                sb.vy += impulse * ny;
                collided = true;
              }
            }
          }
        }

        // 3. 出界击落检测
        for (var k = 0; k < stones.length; k++) {
          var st = stones[k];
          if (!st.alive) continue;
          if (st.x < 0 || st.x > WORLD || st.y < 0 || st.y > WORLD) {
            st.alive = false;
            st.vx = 0;
            st.vy = 0;
            knockedOut = true;
            if (st.side === 1) elim.p1 += 1;
            else elim.p2 += 1;
          }
        }
      }

      // 4. 滑石粉阻尼与静止判定
      var simFrames = (state.meta.simFrames || 0) + 1;
      var anyMoving = false;
      for (var m = 0; m < stones.length; m++) {
        var sm = stones[m];
        if (!sm.alive) continue;
        sm.vx *= FRICTION;
        sm.vy *= FRICTION;
        var spd = Math.hypot(sm.vx, sm.vy);
        var distC = Math.hypot(sm.x - CENTER, sm.y - CENTER);
        var onSteepSlope = distC > HILL_DEADZONE + 4 && distC < HILL_R - 6;
        if (spd > 0.07 || (onSteepSlope && simFrames < MAX_FRAMES - 20)) {
          anyMoving = true;
        } else {
          sm.vx = 0;
          sm.vy = 0;
        }
      }

      var settled = !anyMoving || simFrames >= MAX_FRAMES;
      if (!settled) {
        return {
          state: Object.assign({}, state, {
            scores: countAlive(stones),
            meta: Object.assign({}, state.meta, {
              stones: stones,
              simFrames: simFrames,
              shotEliminated: elim
            })
          }),
          collided: collided,
          knockedOut: knockedOut,
          settled: false
        };
      }

      // 静止收束结算
      for (var z = 0; z < stones.length; z++) {
        stones[z].vx = 0;
        stones[z].vy = 0;
      }
      var counts = countAlive(stones);
      var shooter = state.meta.shooterSide || state.turn;
      var status = "playing";
      var winner = 0;
      if (counts.p1 === 0 && counts.p2 === 0) {
        status = "draw";
      } else if (counts.p2 === 0) {
        status = "player_win";
        winner = 1;
      } else if (counts.p1 === 0) {
        status = "ai_win";
        winner = 2;
      }

      var enemyElim = shooter === 1 ? elim.p2 : elim.p1;
      var selfElim = shooter === 1 ? elim.p1 : elim.p2;
      var evt = "";
      if (enemyElim >= 2) evt = "一击双落";
      else if (enemyElim === 1) evt = "击落敌子";
      else if (selfElim >= 1) evt = "误滑出盘";

      return {
        state: {
          gameId: "tanqi",
          board: [],
          turn: status === "playing" ? (shooter === 1 ? 2 : 1) : shooter,
          status: status,
          winner: winner,
          winningLine: null,
          moveCount: state.moveCount + 1,
          lastMove: { side: shooter, enemyElim: enemyElim, selfElim: selfElim },
          scores: counts,
          meta: {
            stones: stones,
            isSimulating: false,
            simFrames: 0,
            shotEliminated: elim,
            shooterSide: shooter,
            importantEvent: evt
          }
        },
        collided: collided,
        knockedOut: knockedOut,
        settled: true
      };
    }

    function computeAiShot(state, difficulty) {
      if (!state || state.status !== "playing") return null;
      var stones = (state.meta && state.meta.stones) || [];
      var side = state.turn;
      var opp = side === 1 ? 2 : 1;
      var own = stones.filter(function (s) {
        return s.alive && s.side === side;
      });
      var enemies = stones.filter(function (s) {
        return s.alive && s.side === opp;
      });
      if (!own.length || !enemies.length) return null;

      var best = null;
      var bestScore = -Infinity;
      for (var i = 0; i < own.length; i++) {
        var o = own[i];
        for (var j = 0; j < enemies.length; j++) {
          var e = enemies[j];
          var dx = e.x - o.x;
          var dy = e.y - o.y;
          var dist = Math.hypot(dx, dy);
          if (dist < 1) continue;
          // 优先打击离边缘更近的敌子
          var edgeDist = Math.min(e.x, WORLD - e.x, e.y, WORLD - e.y);
          var score = 260 - edgeDist * 1.4 - dist * 0.25;
          // 优先沿将敌子推向最近边界的方向打击
          var ux = dx / dist;
          var uy = dy / dist;
          var projX = e.x + ux * 90;
          var projY = e.y + uy * 90;
          if (projX < 10 || projX > WORLD - 10 || projY < 10 || projY > WORLD - 10) {
            score += 95;
          }
          // 轻微避开路线被己方其他子正挡住的情况
          for (var k = 0; k < own.length; k++) {
            if (k === i) continue;
            var ox = own[k].x - o.x;
            var oy = own[k].y - o.y;
            var t = ox * ux + oy * uy;
            if (t > 0 && t < dist) {
              var perp = Math.abs(ox * uy - oy * ux);
              if (perp < PIECE_R * 2.1) score -= 120;
            }
          }
          if (score > bestScore) {
            bestScore = score;
            best = { own: o, enemy: e, ux: ux, uy: uy, dist: dist };
          }
        }
      }

      if (!best) return null;
      var spread = difficulty === "easy" ? 0.2 : difficulty === "normal" ? 0.08 : 0.022;
      var angle = Math.atan2(best.uy, best.ux) + (Math.random() * 2 - 1) * spread;
      var power = Math.min(MAX_SPEED, Math.max(9.2, 8.8 + best.dist * 0.024));
      return {
        stoneId: best.own.id,
        vx: Math.cos(angle) * power,
        vy: Math.sin(angle) * power,
        targetX: best.enemy.x,
        targetY: best.enemy.y
      };
    }

    function getLegalMoves() {
      return [];
    }

    function applyMove(state) {
      return state;
    }

    function computeAiMove(state, difficulty) {
      return computeAiShot(state, difficulty);
    }

    function formatMoveLabel(move) {
      if (!move) return "开局列阵";
      if (move.enemyElim >= 2) return "一击双落";
      if (move.enemyElim === 1) return "拂子击落敌子";
      if (move.selfElim >= 1) return "借坡误滑出盘";
      return "轻弹试探";
    }

    function summarizeBoardForLLM(state, lastPlayerMove, lastAiMove) {
      var pStr = lastPlayerMove ? formatMoveLabel(lastPlayerMove) : "开局";
      var aStr = lastAiMove ? formatMoveLabel(lastAiMove) : "暂未发弹";
      return (
        "棋种：汉魏弹棋（丰腹高隆中央小丘玉盘，6v6 物理弹射撞落出盘）。当前残子 楼主" +
        state.scores.p1 +
        " : 你" +
        state.scores.p2 +
        "。楼主刚【" +
        pStr +
        "】，你刚【" +
        aStr +
        "】。状态：" +
        state.status +
        "。"
      );
    }

    return {
      id: "tanqi",
      name: "丰腹弹棋",
      shortName: "弹棋",
      subtitle: "汉魏宫廷桌球 · 中央高隆坡面弹射",
      badge: "物理弹射",
      boardMode: "physics",
      cols: 6,
      rows: 6,
      supportsPass: false,
      isPhysics: true,
      rewardBase: 22,
      WORLD: WORLD,
      CENTER: CENTER,
      PIECE_R: PIECE_R,
      HILL_R: HILL_R,
      MAX_SPEED: MAX_SPEED,
      rulesSummary: [
        "汉成帝创制、曹丕最爱的古代桌上台球！双方各执 6 枚玉子分列棋盘两端。",
        "按住己方棋子向后拖拽蓄力，松手即可弹射撞击敌子，将敌子撞出棋盘边缘即淘汰。",
        "棋盘正中「丰腹高隆」呈圆丘坡面，滑入坡中会受重力向外偏滑，善用地形可打出绕弯绝杀！"
      ],
      createInitialState: createInitialState,
      launchShot: launchShot,
      stepPhysics: stepPhysics,
      computeAiShot: computeAiShot,
      getLegalMoves: getLegalMoves,
      applyMove: applyMove,
      computeAiMove: computeAiMove,
      formatMoveLabel: formatMoveLabel,
      summarizeBoardForLLM: summarizeBoardForLLM
    };
  })();

  var GAMES = [
    GomokuAdapter,
    ReversiAdapter,
    XiangqiAdapter,
    Go9Adapter,
    JungleAdapter,
    TicTacToeAdapter,
    LiuboAdapter,
    GewuAdapter,
    TanqiAdapter
  ];
  var GAME_MAP = {
    gomoku: GomokuAdapter,
    reversi: ReversiAdapter,
    xiangqi: XiangqiAdapter,
    go9: Go9Adapter,
    jungle: JungleAdapter,
    tictactoe: TicTacToeAdapter,
    liubo: LiuboAdapter,
    gewu: GewuAdapter,
    tanqi: TanqiAdapter
  };

  function getGame(id) {
    return GAME_MAP[id] || GomokuAdapter;
  }

  return {
    VERSION: "1.2.0",
    GAMES: GAMES,
    GAME_MAP: GAME_MAP,
    getGame: getGame,
    COL_LETTERS: COL_LETTERS
  };
});

