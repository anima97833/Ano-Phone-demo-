/**
 * Milvus/agent_iso_room_app.js
 * 密探私室 2.5D 等距网格交互壳层（覆盖 window.Agent25DPrivateRoomModal）
 * 支持高 DPR 全屏画布、单指拖拽平移、双指捏合/滚轮缩放（0.45x ~ 2.4x）、三面格子点选高亮与极简古风 HUD
 */
(function (global) {
  "use strict";

  var STYLE_ID = "agent-iso-room-shell-style";
  var MIN_ZOOM = 0.45;
  var MAX_ZOOM = 2.4;
  var INTERIOR_ZOOM = 1.75;

  // 预留外部扩展渲染钩子（供后续家具/角色模块注册）
  var entityRenderers = [];
  var latestRoomState = null;

  global.AgentIsoRoomAPI = {
    getSpec: function () {
      return global.AgentIsoRoomMath ? global.AgentIsoRoomMath.SPEC : null;
    },
    registerEntityRenderer: function (fn) {
      if (typeof fn === "function" && entityRenderers.indexOf(fn) === -1) {
        entityRenderers.push(fn);
      }
    },
    unregisterEntityRenderer: function (fn) {
      var idx = entityRenderers.indexOf(fn);
      if (idx !== -1) entityRenderers.splice(idx, 1);
    },
    getLastState: function () {
      return latestRoomState;
    }
  };

  function injectStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".agent-iso-room-shell{position:fixed;inset:0;z-index:9999;background:#46557C;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;font-family:'Noto Serif SC','Songti SC','STSong',serif;}",
      ".agent-iso-room-canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab;}",
      ".agent-iso-room-canvas.is-dragging{cursor:grabbing;}",
      ".agent-iso-room-topbar{position:absolute;top:max(12px,env(safe-area-inset-top));left:max(12px,env(safe-area-inset-left));right:max(12px,env(safe-area-inset-right));display:flex;align-items:center;justify-content:space-between;pointer-events:none;z-index:12;}",
      ".agent-iso-room-top-left{display:flex;align-items:center;gap:10px;pointer-events:auto;}",
      ".agent-iso-room-back-btn{width:40px;height:40px;padding:0;border:none;background:transparent;display:flex;align-items:center;justify-content:center;cursor:pointer;filter:drop-shadow(0 2px 6px rgba(18,24,42,0.45));transition:transform 0.15s ease;}",
      ".agent-iso-room-back-btn:active{transform:scale(0.92);}",
      ".agent-iso-room-back-btn img{width:38px;height:38px;object-fit:contain;display:block;pointer-events:none;}",
      ".agent-iso-room-title-plaque{display:flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(28,35,56,0.68);border:1px solid rgba(232,216,184,0.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:0 3px 10px rgba(12,18,34,0.32);}",
      ".agent-iso-room-title-text{color:#F6EEDB;font-size:14px;font-weight:600;letter-spacing:1px;line-height:1.2;white-space:nowrap;}",
      ".agent-iso-room-spec-badge{color:rgba(232,216,184,0.82);font-size:11px;padding-left:8px;border-left:1px solid rgba(232,216,184,0.28);letter-spacing:0.5px;white-space:nowrap;}",
      ".agent-iso-room-side-tools{position:absolute;top:calc(max(12px,env(safe-area-inset-top)) + 54px);left:max(14px,env(safe-area-inset-left));display:flex;flex-direction:column;gap:12px;z-index:12;pointer-events:auto;}",
      ".agent-iso-room-right-tools{position:absolute;top:calc(max(12px,env(safe-area-inset-top)) + 54px);right:max(14px,env(safe-area-inset-right));display:flex;flex-direction:column;gap:12px;z-index:12;pointer-events:auto;}",
      ".agent-iso-room-studio-frame-wrap{position:fixed;inset:0;z-index:10020;background:rgba(12,16,28,0.88);display:flex;flex-direction:column;}",
      ".agent-iso-room-studio-iframe{width:100%;height:100%;border:none;display:block;background:#1C2336;}",
      ".agent-iso-room-wp-tab-del{margin-left:2px;width:15px;height:15px;border-radius:50%;background:rgba(255,255,255,0.14);color:#F3E9D8;display:inline-flex;align-items:center;justify-content:center;font-size:10px;line-height:1;}",
      ".agent-iso-room-tool-btn{display:flex;flex-direction:column;align-items:center;gap:4px;background:transparent;border:none;padding:0;cursor:pointer;color:#F5ECDA;outline:none;-webkit-tap-highlight-color:transparent;}",
      ".agent-iso-room-tool-circle{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 35% 30%,rgba(58,64,82,0.86),rgba(24,28,42,0.86));border:1.5px solid rgba(228,210,174,0.58);box-shadow:0 3px 10px rgba(10,14,26,0.42),inset 0 1px 2px rgba(255,248,230,0.18);transition:transform 0.14s ease,border-color 0.18s ease,background 0.18s ease;}",
      ".agent-iso-room-tool-btn:active .agent-iso-room-tool-circle{transform:scale(0.92);}",
      ".agent-iso-room-tool-btn.is-active .agent-iso-room-tool-circle{border-color:#9BE59E;background:radial-gradient(circle at 35% 30%,rgba(66,112,78,0.9),rgba(28,54,38,0.9));box-shadow:0 0 12px rgba(124,224,128,0.38),inset 0 1px 2px rgba(255,255,240,0.25);}",
      ".agent-iso-room-tool-label{font-size:11px;font-weight:500;letter-spacing:1px;color:#F7EFE0;text-shadow:0 1px 3px rgba(10,14,26,0.88);line-height:1.1;}",
      ".agent-iso-room-cell-pill{position:absolute;bottom:max(20px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:7px 14px;border-radius:999px;background:rgba(24,31,48,0.78);border:1px solid rgba(155,229,158,0.55);color:#F3F8EE;font-size:12px;letter-spacing:0.8px;box-shadow:0 4px 14px rgba(8,14,28,0.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:12;white-space:nowrap;}",
      ".agent-iso-room-cell-dot{width:8px;height:8px;border-radius:50%;background:#7AD97F;box-shadow:0 0 6px rgba(122,217,127,0.8);flex-shrink:0;}",
      ".agent-iso-room-cell-clear{width:18px;height:18px;border-radius:50%;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.1);color:#E8EFE6;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;font-size:12px;line-height:1;}",
      ".agent-iso-room-unhide-btn{position:absolute;top:max(14px,env(safe-area-inset-top));left:max(14px,env(safe-area-inset-left));width:40px;height:40px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(24,28,42,0.52);border:1.5px solid rgba(228,210,174,0.48);cursor:pointer;z-index:14;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);}",
      ".agent-iso-room-wp-dock{position:absolute;bottom:max(18px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;flex-direction:column;gap:8px;padding:10px 14px;border-radius:16px;background:rgba(24,31,48,0.88);border:1px solid rgba(232,216,184,0.52);box-shadow:0 6px 20px rgba(8,14,28,0.48);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);z-index:13;max-width:calc(100vw - 24px);}",
      ".agent-iso-room-wp-row{display:flex;align-items:center;gap:10px;justify-content:space-between;}",
      ".agent-iso-room-wp-tabs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}",
      ".agent-iso-room-wp-tab{display:flex;align-items:center;gap:6px;padding:4px 9px;border-radius:10px;border:1px solid rgba(232,216,184,0.32);background:rgba(255,248,230,0.06);color:#EAE2CF;font-size:11px;cursor:pointer;font-family:inherit;white-space:nowrap;}",
      ".agent-iso-room-wp-tab.is-selected{border-color:#9BE59E;background:rgba(76,158,86,0.32);color:#F7FFF7;}",
      ".agent-iso-room-wp-thumb{width:18px;height:30px;border-radius:3px;overflow:hidden;border:1px solid rgba(232,216,184,0.55);background:#EFEAD9;flex-shrink:0;}",
      ".agent-iso-room-wp-thumb.is-wide{width:24px;height:30px;}",
      ".agent-iso-room-wp-thumb img{width:100%;height:100%;object-fit:cover;display:block;}",
      ".agent-iso-room-wp-info{display:flex;flex-direction:column;gap:2px;min-width:0;}",
      ".agent-iso-room-wp-name{color:#F6EEDB;font-size:12px;font-weight:600;letter-spacing:0.5px;white-space:nowrap;}",
      ".agent-iso-room-wp-hint{color:rgba(220,232,214,0.82);font-size:11px;white-space:nowrap;}",
      ".agent-iso-room-wp-actions{display:flex;align-items:center;gap:6px;flex-shrink:0;}",
      ".agent-iso-room-wp-act-btn{padding:5px 10px;border-radius:999px;border:1px solid rgba(232,216,184,0.42);background:rgba(255,248,230,0.10);color:#F5ECDA;font-size:11px;cursor:pointer;font-family:inherit;white-space:nowrap;}",
      ".agent-iso-room-wp-act-btn.is-primary{border-color:#9BE59E;background:rgba(76,158,86,0.42);color:#F4FFF4;}"
    ].join("");
    document.head.appendChild(style);
  }

  function clamp(val, min, max) {
    return val < min ? min : (val > max ? max : val);
  }

  function computeFitCamera(viewW, viewH) {
    var M = global.AgentIsoRoomMath;
    if (!M || !viewW || !viewH) {
      return { zoom: 0.72, panX: 0, panY: -20 };
    }
    var b = M.getRoomWorldBounds();
    var bw = Math.max(1, b.maxX - b.minX);
    var bh = Math.max(1, b.maxY - b.minY);
    var zx = (viewW * 0.90) / bw;
    var zy = (viewH * 0.78) / bh;
    var zoom = clamp(Math.min(zx, zy), MIN_ZOOM, 1.35);
    return {
      zoom: zoom,
      panX: -b.centerX * zoom,
      panY: -b.centerY * zoom + viewH * 0.03
    };
  }

  function clampPan(panX, panY, zoom, viewW, viewH) {
    var M = global.AgentIsoRoomMath;
    if (!M) return { panX: panX, panY: panY };
    var b = M.getRoomWorldBounds();
    var halfW = (b.maxX - b.minX) * 0.5 * zoom;
    var halfH = (b.maxY - b.minY) * 0.5 * zoom;
    var maxX = halfW + viewW * 0.25;
    var maxY = halfH + viewH * 0.28;
    var centerPanY = -b.centerY * zoom;
    return {
      panX: clamp(panX, -maxX, maxX),
      panY: clamp(panY, centerPanY - maxY, centerPanY + maxY)
    };
  }

  function createSvgIcon(React, paths) {
    return React.createElement(
      "svg",
      {
        width: 20,
        height: 20,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "#F5ECDA",
        strokeWidth: 1.8,
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      paths
    );
  }

  function AgentIsoPrivateRoomModal(props) {
    var React = global.React;
    if (!React) return null;

    var char = (props && props.char) || {};
    var onClose = (props && props.onClose) || function () {};
    var ownerName = char.name || char.nickname || char.realName || "密探";

    var containerRef = React.useRef(null);
    var canvasRef = React.useRef(null);

    var showGridState = React.useState(true);
    var showGrid = showGridState[0];
    var setShowGrid = showGridState[1];

    var uiHiddenState = React.useState(false);
    var uiHidden = uiHiddenState[0];
    var setUiHidden = uiHiddenState[1];

    var isZoomedInState = React.useState(false);
    var isZoomedIn = isZoomedInState[0];
    var setIsZoomedIn = isZoomedInState[1];

    var selectedCellState = React.useState(null);
    var selectedCell = selectedCellState[0];
    var setSelectedCell = selectedCellState[1];

    var isDraggingState = React.useState(false);
    var isDragging = isDraggingState[0];
    var setIsDragging = isDraggingState[1];

    var wallpaperModeState = React.useState(false);
    var wallpaperMode = wallpaperModeState[0];
    var setWallpaperMode = wallpaperModeState[1];

    var activeWallpaperIdState = React.useState(function () {
      return global.AgentIsoRoomWallpaperEngine
        ? global.AgentIsoRoomWallpaperEngine.getDefaultWallpaper().id
        : "tongyong_ui_center_1x6";
    });
    var activeWallpaperId = activeWallpaperIdState[0];
    var setActiveWallpaperId = activeWallpaperIdState[1];

    var wallpapersState = React.useState(function () {
      return global.AgentIsoRoomWallpaperEngine
        ? global.AgentIsoRoomWallpaperEngine.getRoomWallpapers(char)
        : { wallL: {}, wallR: {} };
    });
    var wallpapers = wallpapersState[0];
    var setWallpapers = wallpapersState[1];

    var catalogTickState = React.useState(0);
    var setCatalogTick = catalogTickState[1];

    var studioOpenState = React.useState(false);
    var studioOpen = studioOpenState[0];
    var setStudioOpen = studioOpenState[1];

    // 可变渲染状态（避免高频拖拽/缩放触发 React 重渲染）
    var stateRef = React.useRef({
      viewW: 0,
      viewH: 0,
      dpr: 1,
      camera: { zoom: 0.72, panX: 0, panY: 0 },
      targetCamera: null,
      fitZoom: 0.72,
      showGrid: true,
      wallpaperMode: false,
      activeWallpaperId: activeWallpaperId,
      wallpapers: wallpapers,
      hoverCell: null,
      hoverColumn: null,
      selectedCell: null,
      ownerName: ownerName,
      char: char,
      needsRedraw: true
    });

    // 同步 React 状态到 ref
    stateRef.current.showGrid = showGrid;
    stateRef.current.wallpaperMode = wallpaperMode;
    stateRef.current.activeWallpaperId = activeWallpaperId;
    stateRef.current.wallpapers = wallpapers;
    stateRef.current.selectedCell = selectedCell;
    stateRef.current.ownerName = ownerName;
    stateRef.current.char = char;
    stateRef.current.needsRedraw = true;

    React.useEffect(function () {
      injectStyles();
      var unsub = global.AgentIsoRoomWallpaperEngine
        ? global.AgentIsoRoomWallpaperEngine.subscribeImageReady(function () {
            setCatalogTick(function (t) { return t + 1; });
            setWallpapers(global.AgentIsoRoomWallpaperEngine.getRoomWallpapers(stateRef.current.char));
            stateRef.current.needsRedraw = true;
          })
        : null;

      if (global.AgentIsoRoomWallpaperEngine && global.AgentIsoRoomWallpaperEngine.reloadFromDB) {
        global.AgentIsoRoomWallpaperEngine.reloadFromDB();
      }

      function onStudioMessage(ev) {
        var msg = ev && ev.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "ISO_ROOM_CLOSE_STUDIO") {
          setStudioOpen(false);
          return;
        }
        if (msg.type === "ISO_ROOM_ADD_WALLPAPER" && msg.payload && global.AgentIsoRoomWallpaperEngine) {
          var added = global.AgentIsoRoomWallpaperEngine.addCustomWallpaper(msg.payload);
          if (added) {
            setCatalogTick(function (t) { return t + 1; });
            setActiveWallpaperId(added.id);
            setWallpaperMode(true);
            setStudioOpen(false);
            stateRef.current.needsRedraw = true;
          }
        }
      }

      global.addEventListener("message", onStudioMessage);
      return function () {
        if (unsub) unsub();
        global.removeEventListener("message", onStudioMessage);
      };
    }, []);

    // 主渲染循环 + 画布尺寸自适应
    React.useEffect(function () {
      var container = containerRef.current;
      var canvas = canvasRef.current;
      if (!container || !canvas) return;

      var ctx = canvas.getContext("2d");
      var rafId = 0;
      var initialized = false;

      function syncCanvasSize() {
        var rect = container.getBoundingClientRect();
        var w = Math.max(1, Math.round(rect.width));
        var h = Math.max(1, Math.round(rect.height));
        var dpr = Math.min(global.devicePixelRatio || 1, 2.5);
        var s = stateRef.current;

        if (w !== s.viewW || h !== s.viewH || dpr !== s.dpr) {
          s.viewW = w;
          s.viewH = h;
          s.dpr = dpr;
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          var fit = computeFitCamera(w, h);
          s.fitZoom = fit.zoom;
          if (!initialized) {
            s.camera.zoom = fit.zoom;
            s.camera.panX = fit.panX;
            s.camera.panY = fit.panY;
            initialized = true;
          } else {
            var clamped = clampPan(s.camera.panX, s.camera.panY, s.camera.zoom, w, h);
            s.camera.panX = clamped.panX;
            s.camera.panY = clamped.panY;
          }
          s.needsRedraw = true;
        }
      }

      syncCanvasSize();

      var resizeObs = null;
      if (typeof ResizeObserver !== "undefined") {
        resizeObs = new ResizeObserver(syncCanvasSize);
        resizeObs.observe(container);
      }
      global.addEventListener("resize", syncCanvasSize);

      function tick() {
        var s = stateRef.current;

        // 平滑镜头插值动画
        if (s.targetCamera) {
          var ease = 0.18;
          s.camera.zoom += (s.targetCamera.zoom - s.camera.zoom) * ease;
          s.camera.panX += (s.targetCamera.panX - s.camera.panX) * ease;
          s.camera.panY += (s.targetCamera.panY - s.camera.panY) * ease;
          s.needsRedraw = true;

          var done =
            Math.abs(s.targetCamera.zoom - s.camera.zoom) < 0.002 &&
            Math.abs(s.targetCamera.panX - s.camera.panX) < 0.5 &&
            Math.abs(s.targetCamera.panY - s.camera.panY) < 0.5;
          if (done) {
            s.camera.zoom = s.targetCamera.zoom;
            s.camera.panX = s.targetCamera.panX;
            s.camera.panY = s.targetCamera.panY;
            s.targetCamera = null;
          }
        }

        if (s.needsRedraw && ctx && global.AgentIsoRoomRenderer && s.viewW > 0 && s.viewH > 0) {
          s.needsRedraw = false;
          ctx.save();
          ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
          global.AgentIsoRoomRenderer.renderFrame(ctx, s.viewW, s.viewH, {
            camera: s.camera,
            ownerName: s.ownerName,
            showGrid: s.showGrid,
            hoverCell: s.wallpaperMode ? null : s.hoverCell,
            hoverColumn: s.wallpaperMode ? s.hoverColumn : null,
            selectedCell: s.wallpaperMode ? null : s.selectedCell,
            onRenderWallSurfaces: global.AgentIsoRoomWallpaperEngine
              ? function (rCtx, M) {
                  global.AgentIsoRoomWallpaperEngine.renderWallpapers(rCtx, M, s.wallpapers);
                }
              : null,
            onRenderEntities: entityRenderers.length > 0
              ? function (rCtx, M) {
                  for (var i = 0; i < entityRenderers.length; i++) {
                    try {
                      entityRenderers[i](rCtx, M, s);
                    } catch (err) {
                      console.warn("[AgentIsoRoom] entity renderer error:", err);
                    }
                  }
                }
              : null
          });
          ctx.restore();

          latestRoomState = {
            char: s.char,
            selectedCell: s.selectedCell,
            hoverCell: s.hoverCell,
            camera: { zoom: s.camera.zoom, panX: s.camera.panX, panY: s.camera.panY },
            showGrid: s.showGrid
          };
        }

        rafId = global.requestAnimationFrame(tick);
      }

      rafId = global.requestAnimationFrame(tick);

      return function () {
        global.cancelAnimationFrame(rafId);
        global.removeEventListener("resize", syncCanvasSize);
        if (resizeObs) resizeObs.disconnect();
      };
    }, []);

    // 手势交互：单指拖拽、双指捏合缩放、桌面滚轮缩放、点击/悬停格子拾取
    React.useEffect(function () {
      var canvas = canvasRef.current;
      if (!canvas) return;

      var pointers = new Map();
      var dragStart = null;
      var movedDist = 0;
      var pinchStart = null;

      function getCanvasPoint(e) {
        var rect = canvas.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
      }

      function getPinchInfo() {
        var pts = Array.from(pointers.values());
        if (pts.length < 2) return null;
        var dx = pts[1].x - pts[0].x;
        var dy = pts[1].y - pts[0].y;
        return {
          dist: Math.max(1, Math.hypot(dx, dy)),
          midX: (pts[0].x + pts[1].x) * 0.5,
          midY: (pts[0].y + pts[1].y) * 0.5
        };
      }

      function updateZoomFlag(zoom) {
        var s = stateRef.current;
        setIsZoomedIn(zoom > s.fitZoom * 1.25);
      }

      function onPointerDown(e) {
        if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }
        var pt = getCanvasPoint(e);
        pointers.set(e.pointerId, pt);
        stateRef.current.targetCamera = null;

        if (pointers.size === 1) {
          dragStart = {
            x: pt.x,
            y: pt.y,
            panX: stateRef.current.camera.panX,
            panY: stateRef.current.camera.panY
          };
          movedDist = 0;
          pinchStart = null;
          setIsDragging(true);
        } else if (pointers.size === 2) {
          var pInfo = getPinchInfo();
          var s = stateRef.current;
          if (pInfo) {
            pinchStart = {
              dist: pInfo.dist,
              midX: pInfo.midX,
              midY: pInfo.midY,
              zoom: s.camera.zoom,
              panX: s.camera.panX,
              panY: s.camera.panY
            };
          }
          dragStart = null;
          movedDist = 999;
        }
      }

      function onPointerMove(e) {
        var pt = getCanvasPoint(e);
        var s = stateRef.current;

        if (pointers.has(e.pointerId)) {
          pointers.set(e.pointerId, pt);

          if (pointers.size === 2 && pinchStart) {
            var pInfo = getPinchInfo();
            if (pInfo) {
              var newZoom = clamp(pinchStart.zoom * (pInfo.dist / pinchStart.dist), MIN_ZOOM, MAX_ZOOM);
              var ratio = newZoom / pinchStart.zoom;
              var cx = pinchStart.midX - s.viewW * 0.5;
              var cy = pinchStart.midY - s.viewH * 0.5;
              var rawPanX = (pInfo.midX - s.viewW * 0.5) - (cx - pinchStart.panX) * ratio;
              var rawPanY = (pInfo.midY - s.viewH * 0.5) - (cy - pinchStart.panY) * ratio;
              var clamped = clampPan(rawPanX, rawPanY, newZoom, s.viewW, s.viewH);
              s.camera.zoom = newZoom;
              s.camera.panX = clamped.panX;
              s.camera.panY = clamped.panY;
              s.needsRedraw = true;
              updateZoomFlag(newZoom);
            }
            return;
          }

          if (pointers.size === 1 && dragStart) {
            var dx = pt.x - dragStart.x;
            var dy = pt.y - dragStart.y;
            movedDist = Math.max(movedDist, Math.hypot(dx, dy));
            if (movedDist > 3) {
              var cPan = clampPan(dragStart.panX + dx, dragStart.panY + dy, s.camera.zoom, s.viewW, s.viewH);
              s.camera.panX = cPan.panX;
              s.camera.panY = cPan.panY;
              s.needsRedraw = true;
            }
          }
          return;
        }

        // 桌面鼠标悬停实时格子 / 墙纸整列预览
        if (e.pointerType === "mouse" && global.AgentIsoRoomMath) {
          var world = global.AgentIsoRoomMath.screenToWorld(pt.x, pt.y, s.camera, s.viewW, s.viewH);
          var hit = global.AgentIsoRoomMath.pickWorldPoint(world.x, world.y);
          if (s.wallpaperMode) {
            var nextCol =
              hit && (hit.plane === "wallL" || hit.plane === "wallR")
                ? { plane: hit.plane, col: hit.plane === "wallL" ? hit.v : hit.u }
                : null;
            var prevCol = s.hoverColumn;
            var colChanged =
              (!nextCol && prevCol) ||
              (nextCol && !prevCol) ||
              (nextCol && prevCol && (nextCol.plane !== prevCol.plane || nextCol.col !== prevCol.col));
            if (colChanged) {
              s.hoverColumn = nextCol;
              s.needsRedraw = true;
            }
          } else {
            var prev = s.hoverCell;
            var changed =
              (!hit && prev) ||
              (hit && !prev) ||
              (hit && prev && (hit.plane !== prev.plane || hit.u !== prev.u || hit.v !== prev.v || hit.z !== prev.z));
            if (changed) {
              s.hoverCell = hit;
              s.needsRedraw = true;
            }
          }
        }
      }

      function onPointerUp(e) {
        var wasSingle = pointers.size === 1;
        var pt = getCanvasPoint(e);
        pointers.delete(e.pointerId);

        if (pointers.size < 2) pinchStart = null;
        if (pointers.size === 0) {
          setIsDragging(false);
          if (wasSingle && movedDist < 7 && global.AgentIsoRoomMath) {
            var s = stateRef.current;
            var world = global.AgentIsoRoomMath.screenToWorld(pt.x, pt.y, s.camera, s.viewW, s.viewH);
            var hit = global.AgentIsoRoomMath.pickWorldPoint(world.x, world.y);
            if (s.wallpaperMode && global.AgentIsoRoomWallpaperEngine) {
              if (hit && (hit.plane === "wallL" || hit.plane === "wallR")) {
                var colIdx = hit.plane === "wallL" ? hit.v : hit.u;
                var updated = global.AgentIsoRoomWallpaperEngine.toggleColumn(
                  s.char,
                  hit.plane,
                  colIdx,
                  s.activeWallpaperId
                );
                setWallpapers(updated);
              }
            } else {
              setSelectedCell(function (prev) {
                if (!hit) return null;
                if (prev && prev.plane === hit.plane && prev.u === hit.u && prev.v === hit.v && prev.z === hit.z) {
                  return null;
                }
                return hit;
              });
            }
          }
          dragStart = null;
        } else if (pointers.size === 1) {
          var remaining = Array.from(pointers.values())[0];
          dragStart = {
            x: remaining.x,
            y: remaining.y,
            panX: stateRef.current.camera.panX,
            panY: stateRef.current.camera.panY
          };
        }
      }

      function onPointerLeave() {
        if (pointers.size === 0 && stateRef.current.hoverCell) {
          stateRef.current.hoverCell = null;
          stateRef.current.needsRedraw = true;
        }
      }

      function onWheel(e) {
        e.preventDefault();
        var s = stateRef.current;
        s.targetCamera = null;
        var pt = getCanvasPoint(e);
        var factor = e.deltaY < 0 ? 1.12 : 0.89;
        var newZoom = clamp(s.camera.zoom * factor, MIN_ZOOM, MAX_ZOOM);
        var ratio = newZoom / s.camera.zoom;
        var cx = pt.x - s.viewW * 0.5;
        var cy = pt.y - s.viewH * 0.5;
        var rawPanX = cx - (cx - s.camera.panX) * ratio;
        var rawPanY = cy - (cy - s.camera.panY) * ratio;
        var clamped = clampPan(rawPanX, rawPanY, newZoom, s.viewW, s.viewH);
        s.camera.zoom = newZoom;
        s.camera.panX = clamped.panX;
        s.camera.panY = clamped.panY;
        s.needsRedraw = true;
        updateZoomFlag(newZoom);
      }

      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointercancel", onPointerUp);
      canvas.addEventListener("pointerleave", onPointerLeave);
      canvas.addEventListener("wheel", onWheel, { passive: false });

      return function () {
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("pointerleave", onPointerLeave);
        canvas.removeEventListener("wheel", onWheel);
      };
    }, []);

    function handleToggleZoom() {
      var s = stateRef.current;
      var M = global.AgentIsoRoomMath;
      if (!M) return;

      if (s.camera.zoom > s.fitZoom * 1.25) {
        var fit = computeFitCamera(s.viewW, s.viewH);
        s.targetCamera = fit;
        setIsZoomedIn(false);
      } else {
        // 放大到宽敞室内视角，聚焦室内地面中心 (7.5, 7.5, 0)
        var centerPt = M.project(M.SPEC.FLOOR_U * 0.5, M.SPEC.FLOOR_V * 0.5, 0.4);
        var zoom = clamp(Math.max(INTERIOR_ZOOM, s.fitZoom * 2.1), MIN_ZOOM, MAX_ZOOM);
        var clamped = clampPan(-centerPt.x * zoom, -centerPt.y * zoom, zoom, s.viewW, s.viewH);
        s.targetCamera = {
          zoom: zoom,
          panX: clamped.panX,
          panY: clamped.panY
        };
        setIsZoomedIn(true);
      }
      s.needsRedraw = true;
    }

    function handleToggleGrid() {
      setShowGrid(function (v) { return !v; });
    }

    function handleToggleHide() {
      setUiHidden(function (v) { return !v; });
    }

    function handleToggleWallpaperMode() {
      setWallpaperMode(function (v) {
        if (!v) setSelectedCell(null);
        return !v;
      });
    }

    function handleClearWallpapers() {
      if (!global.AgentIsoRoomWallpaperEngine) return;
      setWallpapers(global.AgentIsoRoomWallpaperEngine.clearRoom(char));
    }

    function handleFillAllWallpapers() {
      if (!global.AgentIsoRoomWallpaperEngine) return;
      setWallpapers(global.AgentIsoRoomWallpaperEngine.fillAllWalls(char, activeWallpaperId));
    }

    var wallpaperIcon = createSvgIcon(React, [
      React.createElement("rect", { key: "r1", x: 4, y: 4, width: 12, height: 6, rx: 1.5 }),
      React.createElement("path", { key: "p1", d: "M16 7h2.5a1.5 1.5 0 0 1 1.5 1.5v2a1.5 1.5 0 0 1-1.5 1.5H12v3" }),
      React.createElement("rect", { key: "r2", x: 10, y: 15, width: 4, height: 6, rx: 1 })
    ]);

    var scissorsIcon = createSvgIcon(React, [
      React.createElement("circle", { key: "c1", cx: 6, cy: 6, r: 2.6 }),
      React.createElement("circle", { key: "c2", cx: 6, cy: 18, r: 2.6 }),
      React.createElement("line", { key: "l1", x1: 8.2, y1: 7.8, x2: 20, y2: 19 }),
      React.createElement("line", { key: "l2", x1: 8.2, y1: 16.2, x2: 20, y2: 5 })
    ]);

    var zoomIcon = createSvgIcon(React, [
      React.createElement("circle", { key: "c", cx: 11, cy: 11, r: 6.5 }),
      React.createElement("line", { key: "l1", x1: 16, y1: 16, x2: 20.5, y2: 20.5 }),
      isZoomedIn
        ? React.createElement("line", { key: "m", x1: 8.5, y1: 11, x2: 13.5, y2: 11 })
        : React.createElement("path", { key: "p", d: "M11 8.5V13.5M8.5 11H13.5" })
    ]);

    var gridIcon = createSvgIcon(React, [
      React.createElement("polygon", { key: "p1", points: "12 3 21 8.5 12 14 3 8.5 12 3" }),
      React.createElement("polyline", { key: "p2", points: "3 13 12 18.5 21 13" }),
      React.createElement("line", { key: "l1", x1: 7.5, y1: 5.8, x2: 16.5, y2: 11.2 }),
      React.createElement("line", { key: "l2", x1: 16.5, y1: 5.8, x2: 7.5, y2: 11.2 })
    ]);

    var eyeIcon = createSvgIcon(React, [
      React.createElement("path", { key: "p1", d: "M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" }),
      React.createElement("circle", { key: "c1", cx: 12, cy: 12, r: 2.8 })
    ]);

    var selectedLabel =
      selectedCell && global.AgentIsoRoomMath
        ? global.AgentIsoRoomMath.formatCellLabel(selectedCell)
        : "";

    return React.createElement(
      "div",
      { ref: containerRef, className: "agent-iso-room-shell" },
      React.createElement("canvas", {
        ref: canvasRef,
        className: "agent-iso-room-canvas" + (isDragging ? " is-dragging" : "")
      }),
      !uiHidden &&
        React.createElement(
          "div",
          { className: "agent-iso-room-topbar" },
          React.createElement(
            "div",
            { className: "agent-iso-room-top-left" },
            React.createElement(
              "button",
              {
                type: "button",
                className: "agent-iso-room-back-btn",
                onClick: onClose,
                "aria-label": "返回"
              },
              React.createElement("img", {
                src: "通用图标/返回按钮.png",
                alt: "返回"
              })
            ),
            React.createElement(
              "div",
              { className: "agent-iso-room-title-plaque" },
              React.createElement("span", { className: "agent-iso-room-title-text" }, ownerName + " · 密探私室"),
              React.createElement("span", { className: "agent-iso-room-spec-badge" }, "15×15 · 墙15×6")
            )
          )
        ),
      !uiHidden &&
        React.createElement(
          "div",
          { className: "agent-iso-room-side-tools" },
          React.createElement(
            "button",
            {
              type: "button",
              className: "agent-iso-room-tool-btn" + (isZoomedIn ? " is-active" : ""),
              onClick: handleToggleZoom
            },
            React.createElement("span", { className: "agent-iso-room-tool-circle" }, zoomIcon),
            React.createElement("span", { className: "agent-iso-room-tool-label" }, isZoomedIn ? "全景" : "缩放")
          ),
          React.createElement(
            "button",
            {
              type: "button",
              className: "agent-iso-room-tool-btn" + (showGrid ? " is-active" : ""),
              onClick: handleToggleGrid
            },
            React.createElement("span", { className: "agent-iso-room-tool-circle" }, gridIcon),
            React.createElement("span", { className: "agent-iso-room-tool-label" }, "网格")
          ),
          React.createElement(
            "button",
            {
              type: "button",
              className: "agent-iso-room-tool-btn",
              onClick: handleToggleHide
            },
            React.createElement("span", { className: "agent-iso-room-tool-circle" }, eyeIcon),
            React.createElement("span", { className: "agent-iso-room-tool-label" }, "隐藏")
          ),
          global.AgentIsoRoomWallpaperEngine &&
            React.createElement(
              "button",
              {
                type: "button",
                className: "agent-iso-room-tool-btn" + (wallpaperMode ? " is-active" : ""),
                onClick: handleToggleWallpaperMode
              },
              React.createElement("span", { className: "agent-iso-room-tool-circle" }, wallpaperIcon),
              React.createElement("span", { className: "agent-iso-room-tool-label" }, "墙纸")
            )
        ),
      !uiHidden &&
        React.createElement(
          "div",
          { className: "agent-iso-room-right-tools" },
          React.createElement(
            "button",
            {
              type: "button",
              className: "agent-iso-room-tool-btn",
              onClick: function () { setStudioOpen(true); }
            },
            React.createElement("span", { className: "agent-iso-room-tool-circle" }, scissorsIcon),
            React.createElement("span", { className: "agent-iso-room-tool-label" }, "裁墙纸")
          )
        ),
      uiHidden &&
        React.createElement(
          "button",
          {
            type: "button",
            className: "agent-iso-room-unhide-btn",
            onClick: handleToggleHide,
            "aria-label": "显示界面"
          },
          eyeIcon
        ),
      !uiHidden &&
        wallpaperMode &&
        global.AgentIsoRoomWallpaperEngine &&
        (function () {
          var engine = global.AgentIsoRoomWallpaperEngine;
          var catalog = engine.getCatalog ? engine.getCatalog() : (engine.CATALOG || []);
          var pastedCount =
            Object.keys(wallpapers.wallL || {}).length +
            Object.keys(wallpapers.wallR || {}).length;
          return React.createElement(
            "div",
            { className: "agent-iso-room-wp-dock" },
            React.createElement(
              "div",
              { className: "agent-iso-room-wp-tabs" },
              catalog.map(function (item) {
                var isSel = item.id === activeWallpaperId;
                return React.createElement(
                  "button",
                  {
                    key: item.id,
                    type: "button",
                    className: "agent-iso-room-wp-tab" + (isSel ? " is-selected" : ""),
                    onClick: function () { setActiveWallpaperId(item.id); }
                  },
                  React.createElement(
                    "span",
                    { className: "agent-iso-room-wp-thumb" + (item.spanCols > 1 ? " is-wide" : "") },
                    React.createElement("img", { src: item.src, alt: item.shortName })
                  ),
                  React.createElement("span", null, item.shortName),
                  item.isCustom &&
                    React.createElement(
                      "span",
                      {
                        className: "agent-iso-room-wp-tab-del",
                        onClick: function (ev) {
                          ev.stopPropagation();
                          engine.removeCustomWallpaper(item.id);
                          setCatalogTick(function (t) { return t + 1; });
                          if (activeWallpaperId === item.id) {
                            setActiveWallpaperId(engine.getDefaultWallpaper().id);
                          }
                        }
                      },
                      "×"
                    )
                );
              })
            ),
            React.createElement(
              "div",
              { className: "agent-iso-room-wp-row" },
              React.createElement(
                "div",
                { className: "agent-iso-room-wp-info" },
                React.createElement("span", { className: "agent-iso-room-wp-hint" }, "已贴 " + pastedCount + " 列 · 点墙面逐列贴/撤")
              ),
              React.createElement(
                "div",
                { className: "agent-iso-room-wp-actions" },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "agent-iso-room-wp-act-btn",
                    onClick: handleFillAllWallpapers
                  },
                  "铺满双墙"
                ),
                pastedCount > 0 &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-wp-act-btn",
                      onClick: handleClearWallpapers
                    },
                    "清空"
                  ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "agent-iso-room-wp-act-btn is-primary",
                    onClick: handleToggleWallpaperMode
                  },
                  "完成"
                )
              )
            )
          );
        })(),
      !uiHidden &&
        !wallpaperMode &&
        selectedLabel &&
        React.createElement(
          "div",
          { className: "agent-iso-room-cell-pill" },
          React.createElement("span", { className: "agent-iso-room-cell-dot" }),
          React.createElement("span", null, "已选格：" + selectedLabel),
          React.createElement(
            "button",
            {
              type: "button",
              className: "agent-iso-room-cell-clear",
              onClick: function () { setSelectedCell(null); },
              "aria-label": "取消选中"
            },
            "×"
          )
        ),
      studioOpen &&
        React.createElement(
          "div",
          { className: "agent-iso-room-studio-frame-wrap" },
          React.createElement("iframe", {
            className: "agent-iso-room-studio-iframe",
            src: "密探私室-墙纸工坊.html?v=1795720000630",
            title: "密探私室墙纸裁切工坊"
          })
        )
    );
  }

  // 轻量覆盖原密探私室弹窗组件（Milvus/app.min.js 保持 0 改动）
  global.Agent25DPrivateRoomModal = AgentIsoPrivateRoomModal;
})(typeof window !== "undefined" ? window : globalThis);

