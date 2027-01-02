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
      ".agent-iso-room-side-tools{position:absolute;top:calc(max(12px,env(safe-area-inset-top)) + 52px);left:max(12px,env(safe-area-inset-left));display:flex;flex-direction:column;gap:9px;z-index:12;pointer-events:auto;}",
      ".agent-iso-room-right-tools{position:absolute;top:calc(max(12px,env(safe-area-inset-top)) + 52px);right:max(12px,env(safe-area-inset-right));display:flex;flex-direction:column;gap:9px;z-index:12;pointer-events:auto;}",
      ".agent-iso-room-studio-frame-wrap{position:fixed;inset:0;z-index:10020;background:rgba(12,16,28,0.88);display:flex;flex-direction:column;}",
      ".agent-iso-room-studio-iframe{width:100%;height:100%;border:none;display:block;background:#F6F5F0;}",
      ".agent-iso-room-wp-tab-del{margin-left:2px;width:15px;height:15px;border-radius:50%;background:rgba(255,255,255,0.14);color:#F3E9D8;display:inline-flex;align-items:center;justify-content:center;font-size:10px;line-height:1;}",
      ".agent-iso-room-tool-btn{display:flex;flex-direction:column;align-items:center;gap:3px;background:transparent;border:none;padding:0;cursor:pointer;color:#F8F4EC;outline:none;-webkit-tap-highlight-color:transparent;}",
      ".agent-iso-room-tool-circle{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(26,32,46,0.34);border:1px solid rgba(255,255,255,0.32);backdrop-filter:blur(12px) saturate(140%);-webkit-backdrop-filter:blur(12px) saturate(140%);box-shadow:0 2px 8px rgba(10,14,26,0.22),inset 0 1px 1px rgba(255,255,255,0.24);transition:transform 0.14s ease,border-color 0.18s ease,background 0.18s ease;}",
      ".agent-iso-room-tool-btn:active .agent-iso-room-tool-circle{transform:scale(0.91);}",
      ".agent-iso-room-tool-btn.is-active .agent-iso-room-tool-circle{border-color:rgba(168,236,174,0.85);background:rgba(68,128,82,0.48);box-shadow:0 0 10px rgba(132,226,142,0.32),inset 0 1px 1px rgba(255,255,255,0.28);}",
      ".agent-iso-room-tool-label{font-size:10px;font-weight:500;letter-spacing:0.6px;color:rgba(250,246,238,0.95);text-shadow:0 1px 3px rgba(10,14,26,0.75);line-height:1.1;}",
      ".agent-iso-room-arrange-wrap{position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(18px,env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:flex-end;gap:8px;z-index:14;pointer-events:auto;}",
      ".agent-iso-room-arrange-fab{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:999px;background:rgba(26,32,46,0.36);border:1px solid rgba(255,255,255,0.34);backdrop-filter:blur(12px) saturate(145%);-webkit-backdrop-filter:blur(12px) saturate(145%);color:#FAF6EE;font-size:12px;font-weight:600;letter-spacing:0.8px;font-family:inherit;cursor:pointer;box-shadow:0 4px 12px rgba(10,14,26,0.24),inset 0 1px 1px rgba(255,255,255,0.24);transition:transform 0.14s ease,background 0.18s ease,border-color 0.18s ease;}",
      ".agent-iso-room-arrange-fab:active{transform:scale(0.94);}",
      ".agent-iso-room-drawer{position:absolute;left:0;right:0;bottom:0;z-index:16;display:flex;flex-direction:column;background:#FAF3E3;border-top:1px solid #D7C6A8;border-radius:16px 16px 0 0;box-shadow:0 -8px 28px rgba(16,20,34,0.32);overflow:hidden;padding-bottom:env(safe-area-inset-bottom);}",
      ".agent-iso-room-drawer-top{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;background:#DDD4C3;border-bottom:1px solid #CEC2AC;}",
      ".agent-iso-room-drawer-scope{display:inline-flex;align-items:center;gap:5px;padding:4px 13px;border-radius:999px;background:linear-gradient(180deg,#F2D4A4 0%,#E5B97E 100%);border:1px solid #CFA066;color:#4E3520;font-size:12px;font-weight:700;letter-spacing:0.8px;box-shadow:inset 0 1px 0 rgba(255,248,232,0.7);}",
      ".agent-iso-room-drawer-top-acts{display:flex;align-items:center;gap:6px;margin-left:auto;}",
      ".agent-iso-room-drawer-pill{height:26px;padding:0 10px;border-radius:999px;border:1px solid #C8B79A;background:rgba(252,247,236,0.88);color:#5A412A;font-size:11px;font-weight:600;font-family:inherit;cursor:pointer;white-space:nowrap;transition:transform 0.12s ease,background 0.15s ease;}",
      ".agent-iso-room-drawer-pill:active{transform:scale(0.95);}",
      ".agent-iso-room-drawer-pill.is-warm{background:linear-gradient(180deg,#F2D4A4 0%,#E5B97E 100%);border-color:#C99A60;color:#4A311C;}",
      ".agent-iso-room-drawer-close{width:26px;height:26px;border-radius:50%;border:1px solid #CBB99B;background:#FAF3E3;color:#6E5338;display:inline-flex;align-items:center;justify-content:center;font-size:15px;line-height:1;cursor:pointer;padding:0;flex-shrink:0;}",
      ".agent-iso-room-drawer-subtabs{display:flex;align-items:center;justify-content:space-between;background:#F3EBD8;border-bottom:1px solid #E2D5BC;padding:0 8px 0 6px;min-height:36px;}",
      ".agent-iso-room-drawer-tab-list{display:flex;align-items:stretch;gap:2px;overflow-x:auto;scrollbar-width:none;}",
      ".agent-iso-room-drawer-tab-list::-webkit-scrollbar{display:none;}",
      ".agent-iso-room-drawer-subtab{position:relative;padding:8px 18px;border:none;background:transparent;color:#6C543E;font-size:13px;font-weight:600;letter-spacing:1px;font-family:inherit;cursor:pointer;white-space:nowrap;transition:background 0.15s ease,color 0.15s ease;}",
      ".agent-iso-room-drawer-subtab.is-active{background:linear-gradient(180deg,#F6D09B 0%,#ECB97C 100%);color:#462F1B;border-radius:6px 6px 0 0;}",
      ".agent-iso-room-drawer-submeta{display:flex;align-items:center;gap:8px;flex-shrink:0;}",
      ".agent-iso-room-drawer-hint{font-size:11px;color:#8A7258;white-space:nowrap;}",
      ".agent-iso-room-drawer-fold{width:26px;height:24px;border-radius:6px;border:1px solid #D8C6A8;background:#FAF3E3;color:#7A5E42;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}",
      ".agent-iso-room-drawer-body{padding:10px 10px 12px;max-height:192px;overflow-y:auto;background:#FAF3E3;}",
      ".agent-iso-room-drawer-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}",
      "@media(min-width:640px){.agent-iso-room-drawer-grid{grid-template-columns:repeat(6,minmax(0,1fr));}}",
      ".agent-iso-room-item-card{display:flex;flex-direction:column;align-items:center;gap:4px;background:transparent;border:none;padding:0;cursor:pointer;font-family:inherit;min-width:0;}",
      ".agent-iso-room-item-box{position:relative;width:100%;aspect-ratio:1/1;border-radius:8px;background:#EFE6D4;border:1.5px solid #DDD0B8;overflow:hidden;display:flex;align-items:center;justify-content:center;transition:border-color 0.15s ease,box-shadow 0.15s ease,transform 0.12s ease;}",
      ".agent-iso-room-item-card:active .agent-iso-room-item-box{transform:scale(0.96);}",
      ".agent-iso-room-item-card.is-selected .agent-iso-room-item-box{border-color:#D08F44;box-shadow:0 0 0 2px rgba(232,174,102,0.38);background:#F6EBD6;}",
      ".agent-iso-room-item-box img{width:100%;height:100%;object-fit:cover;display:block;}",
      ".agent-iso-room-item-box.is-wall-strip img{width:62%;height:88%;object-fit:cover;border-radius:3px;box-shadow:0 2px 6px rgba(60,42,24,0.18);}",
      ".agent-iso-room-item-box.is-decor img{width:84%;height:84%;object-fit:contain;filter:drop-shadow(0 2px 4px rgba(60,42,24,0.22));}",
      ".agent-iso-room-item-badge{position:absolute;top:3px;right:3px;padding:1px 5px;border-radius:999px;background:rgba(250,244,232,0.92);border:1px solid rgba(196,178,148,0.6);font-size:9px;font-weight:700;color:#6E8B4E;line-height:1.25;}",
      ".agent-iso-room-item-badge.is-muted{color:#8D7B66;}",
      ".agent-iso-room-item-del{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;border:none;background:rgba(76,52,32,0.68);color:#FAF3E3;font-size:10px;line-height:1;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}",
      ".agent-iso-room-item-name{width:100%;font-size:11px;font-weight:500;color:#523B28;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.25;}",
      ".agent-iso-room-item-add{border-style:dashed;border-color:#CBB89A;background:#F4ECDB;color:#7D6246;flex-direction:column;gap:3px;font-size:10px;font-weight:600;}",
      ".agent-iso-room-cell-pill{position:absolute;bottom:max(20px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:7px 14px;border-radius:999px;background:rgba(24,31,48,0.78);border:1px solid rgba(155,229,158,0.55);color:#F3F8EE;font-size:12px;letter-spacing:0.8px;box-shadow:0 4px 14px rgba(8,14,28,0.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);z-index:12;white-space:nowrap;}",
      ".agent-iso-room-cell-dot{width:8px;height:8px;border-radius:50%;background:#7AD97F;box-shadow:0 0 6px rgba(122,217,127,0.8);flex-shrink:0;}",
      ".agent-iso-room-cell-clear{width:18px;height:18px;border-radius:50%;border:1px solid rgba(255,255,255,0.25);background:rgba(255,255,255,0.1);color:#E8EFE6;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;font-size:12px;line-height:1;}",
      ".agent-iso-room-unhide-btn{position:absolute;top:max(14px,env(safe-area-inset-top));left:max(14px,env(safe-area-inset-left));width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(26,32,46,0.34);border:1px solid rgba(255,255,255,0.32);cursor:pointer;z-index:14;backdrop-filter:blur(12px) saturate(140%);-webkit-backdrop-filter:blur(12px) saturate(140%);}"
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

  function createSvgIcon(React, paths, size) {
    var sz = size || 15;
    return React.createElement(
      "svg",
      {
        width: sz,
        height: sz,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "#FAF6EE",
        strokeWidth: 1.85,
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

    var floorModeState = React.useState(false);
    var floorMode = floorModeState[0];
    var setFloorMode = floorModeState[1];

    var activeFloorIdState = React.useState(function () {
      var def = global.AgentIsoRoomFloorEngine && global.AgentIsoRoomFloorEngine.getDefaultFloor
        ? global.AgentIsoRoomFloorEngine.getDefaultFloor()
        : null;
      return def ? def.id : "builtin_floor_bluestone_1x1";
    });
    var activeFloorId = activeFloorIdState[0];
    var setActiveFloorId = activeFloorIdState[1];

    var roomFloorState = React.useState(function () {
      return global.AgentIsoRoomFloorEngine
        ? global.AgentIsoRoomFloorEngine.getRoomFloor(char)
        : {};
    });
    var roomFloor = roomFloorState[0];
    var setRoomFloor = roomFloorState[1];

    var decorModeState = React.useState(false);
    var decorMode = decorModeState[0];
    var setDecorMode = decorModeState[1];

    var activeDecorIdState = React.useState(function () {
      var defD = global.AgentIsoRoomWallDecorEngine && global.AgentIsoRoomWallDecorEngine.getDefaultDecor
        ? global.AgentIsoRoomWallDecorEngine.getDefaultDecor()
        : null;
      return defD ? defD.id : "builtin_wd_scroll_1x3";
    });
    var activeDecorId = activeDecorIdState[0];
    var setActiveDecorId = activeDecorIdState[1];

    var decorFlipXState = React.useState(false);
    var decorFlipX = decorFlipXState[0];
    var setDecorFlipX = decorFlipXState[1];

    var roomDecorsState = React.useState(function () {
      return global.AgentIsoRoomWallDecorEngine
        ? global.AgentIsoRoomWallDecorEngine.getRoomDecors(char)
        : [];
    });
    var roomDecors = roomDecorsState[0];
    var setRoomDecors = roomDecorsState[1];

    var furnitureModeState = React.useState(false);
    var furnitureMode = furnitureModeState[0];
    var setFurnitureMode = furnitureModeState[1];

    var activeFurnitureIdState = React.useState(function () {
      var defFn = global.AgentIsoRoomFurnitureEngine && global.AgentIsoRoomFurnitureEngine.getDefaultFurniture
        ? global.AgentIsoRoomFurnitureEngine.getDefaultFurniture()
        : null;
      return defFn ? defFn.id : "builtin_fn_table_2x1";
    });
    var activeFurnitureId = activeFurnitureIdState[0];
    var setActiveFurnitureId = activeFurnitureIdState[1];

    var furnitureRotatedState = React.useState(false);
    var furnitureRotated = furnitureRotatedState[0];
    var setFurnitureRotated = furnitureRotatedState[1];

    var roomFurnituresState = React.useState(function () {
      return global.AgentIsoRoomFurnitureEngine
        ? global.AgentIsoRoomFurnitureEngine.getRoomFurnitures(char)
        : [];
    });
    var roomFurnitures = roomFurnituresState[0];
    var setRoomFurnitures = roomFurnituresState[1];

    var catalogTickState = React.useState(0);
    var setCatalogTick = catalogTickState[1];

    var studioOpenState = React.useState(false);
    var studioOpen = studioOpenState[0];
    var setStudioOpen = studioOpenState[1];

    var studioTabState = React.useState("wall");
    var studioTab = studioTabState[0];
    var setStudioTab = studioTabState[1];

    var arrangeMenuOpenState = React.useState(false);
    var arrangeMenuOpen = arrangeMenuOpenState[0];
    var setArrangeMenuOpen = arrangeMenuOpenState[1];

    var drawerCollapsedState = React.useState(false);
    var drawerCollapsed = drawerCollapsedState[0];
    var setDrawerCollapsed = drawerCollapsedState[1];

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
      floorMode: false,
      activeFloorId: activeFloorId,
      roomFloor: roomFloor,
      decorMode: false,
      activeDecorId: activeDecorId,
      decorFlipX: false,
      roomDecors: roomDecors,
      furnitureMode: false,
      activeFurnitureId: activeFurnitureId,
      furnitureRotated: false,
      roomFurnitures: roomFurnitures,
      hoverCell: null,
      hoverColumn: null,
      hoverWallRect: null,
      hoverFloorRect: null,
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
    stateRef.current.floorMode = floorMode;
    stateRef.current.activeFloorId = activeFloorId;
    stateRef.current.roomFloor = roomFloor;
    stateRef.current.decorMode = decorMode;
    stateRef.current.activeDecorId = activeDecorId;
    stateRef.current.decorFlipX = decorFlipX;
    stateRef.current.roomDecors = roomDecors;
    stateRef.current.furnitureMode = furnitureMode;
    stateRef.current.activeFurnitureId = activeFurnitureId;
    stateRef.current.furnitureRotated = furnitureRotated;
    stateRef.current.roomFurnitures = roomFurnitures;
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

      var unsubFloor = global.AgentIsoRoomFloorEngine
        ? global.AgentIsoRoomFloorEngine.subscribeImageReady(function () {
            setCatalogTick(function (t) { return t + 1; });
            setRoomFloor(global.AgentIsoRoomFloorEngine.getRoomFloor(stateRef.current.char));
            stateRef.current.needsRedraw = true;
          })
        : null;

      var unsubDecor = global.AgentIsoRoomWallDecorEngine
        ? global.AgentIsoRoomWallDecorEngine.subscribeImageReady(function () {
            setCatalogTick(function (t) { return t + 1; });
            setRoomDecors(global.AgentIsoRoomWallDecorEngine.getRoomDecors(stateRef.current.char));
            stateRef.current.needsRedraw = true;
          })
        : null;

      var unsubFurniture = global.AgentIsoRoomFurnitureEngine
        ? global.AgentIsoRoomFurnitureEngine.subscribeImageReady(function () {
            setCatalogTick(function (t) { return t + 1; });
            setRoomFurnitures(global.AgentIsoRoomFurnitureEngine.getRoomFurnitures(stateRef.current.char));
            stateRef.current.needsRedraw = true;
          })
        : null;

      if (global.AgentIsoRoomWallpaperEngine && global.AgentIsoRoomWallpaperEngine.reloadFromDB) {
        global.AgentIsoRoomWallpaperEngine.reloadFromDB();
      }
      if (global.AgentIsoRoomFloorEngine && global.AgentIsoRoomFloorEngine.reloadFromDB) {
        global.AgentIsoRoomFloorEngine.reloadFromDB();
      }
      if (global.AgentIsoRoomWallDecorEngine && global.AgentIsoRoomWallDecorEngine.reloadFromDB) {
        global.AgentIsoRoomWallDecorEngine.reloadFromDB();
      }
      if (global.AgentIsoRoomFurnitureEngine && global.AgentIsoRoomFurnitureEngine.reloadFromDB) {
        global.AgentIsoRoomFurnitureEngine.reloadFromDB();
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
            setFloorMode(false);
            setDecorMode(false);
            setFurnitureMode(false);
            setWallpaperMode(true);
            setArrangeMenuOpen(true);
            setDrawerCollapsed(false);
            setStudioOpen(false);
            stateRef.current.needsRedraw = true;
          }
          return;
        }
        if (msg.type === "ISO_ROOM_ADD_FLOOR" && msg.payload && global.AgentIsoRoomFloorEngine) {
          var addedFloor = global.AgentIsoRoomFloorEngine.addCustomFloor(msg.payload);
          if (addedFloor) {
            setCatalogTick(function (t) { return t + 1; });
            setActiveFloorId(addedFloor.id);
            setWallpaperMode(false);
            setDecorMode(false);
            setFurnitureMode(false);
            setFloorMode(true);
            setArrangeMenuOpen(true);
            setDrawerCollapsed(false);
            setStudioOpen(false);
            stateRef.current.needsRedraw = true;
          }
          return;
        }
        if (msg.type === "ISO_ROOM_ADD_WALL_DECOR" && msg.payload && global.AgentIsoRoomWallDecorEngine) {
          var addedDecor = global.AgentIsoRoomWallDecorEngine.addCustomDecor(msg.payload);
          if (addedDecor) {
            setCatalogTick(function (t) { return t + 1; });
            setActiveDecorId(addedDecor.id);
            setDecorFlipX(Boolean(addedDecor.flipX));
            setWallpaperMode(false);
            setFloorMode(false);
            setFurnitureMode(false);
            setDecorMode(true);
            setArrangeMenuOpen(true);
            setDrawerCollapsed(false);
            setStudioOpen(false);
            stateRef.current.needsRedraw = true;
          }
          return;
        }
        if (msg.type === "ISO_ROOM_ADD_FURNITURE" && msg.payload && global.AgentIsoRoomFurnitureEngine) {
          var addedFurn = global.AgentIsoRoomFurnitureEngine.addCustomFurniture(msg.payload);
          if (addedFurn) {
            setCatalogTick(function (t) { return t + 1; });
            setActiveFurnitureId(addedFurn.id);
            setFurnitureRotated(false);
            setWallpaperMode(false);
            setFloorMode(false);
            setDecorMode(false);
            setFurnitureMode(true);
            setArrangeMenuOpen(true);
            setDrawerCollapsed(false);
            setStudioOpen(false);
            stateRef.current.needsRedraw = true;
          }
        }
      }

      global.addEventListener("message", onStudioMessage);
      return function () {
        if (unsub) unsub();
        if (unsubFloor) unsubFloor();
        if (unsubDecor) unsubDecor();
        if (unsubFurniture) unsubFurniture();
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
            hoverCell: (s.wallpaperMode || s.decorMode || s.furnitureMode)
              ? null
              : (s.floorMode ? (s.hoverCell && s.hoverCell.plane === "floor" ? s.hoverCell : null) : s.hoverCell),
            hoverColumn: s.wallpaperMode ? s.hoverColumn : null,
            hoverWallRect: s.decorMode ? s.hoverWallRect : null,
            hoverFloorRect: s.furnitureMode ? s.hoverFloorRect : null,
            selectedCell: (s.wallpaperMode || s.floorMode || s.decorMode || s.furnitureMode) ? null : s.selectedCell,
            onRenderFloorSurfaces: global.AgentIsoRoomFloorEngine
              ? function (rCtx, M) {
                  global.AgentIsoRoomFloorEngine.renderFloor(rCtx, M, s.roomFloor);
                }
              : null,
            onRenderWallSurfaces: global.AgentIsoRoomWallpaperEngine
              ? function (rCtx, M) {
                  global.AgentIsoRoomWallpaperEngine.renderWallpapers(rCtx, M, s.wallpapers);
                }
              : null,
            onRenderWallDecors: global.AgentIsoRoomWallDecorEngine
              ? function (rCtx, M) {
                  global.AgentIsoRoomWallDecorEngine.renderWallDecors(rCtx, M, s.roomDecors);
                }
              : null,
            onRenderEntities: (global.AgentIsoRoomFurnitureEngine || entityRenderers.length > 0)
              ? function (rCtx, M) {
                  if (global.AgentIsoRoomFurnitureEngine) {
                    global.AgentIsoRoomFurnitureEngine.renderFurnitures(rCtx, M, s.roomFurnitures);
                  }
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
          if (s.furnitureMode && global.AgentIsoRoomFurnitureEngine) {
            var nextFRect = null;
            if (hit && hit.plane === "floor") {
              var fItem = global.AgentIsoRoomFurnitureEngine.getCatalogItem(s.activeFurnitureId)
                || global.AgentIsoRoomFurnitureEngine.getDefaultFurniture();
              if (fItem) {
                var effU = s.furnitureRotated ? fItem.spanV : fItem.spanU;
                var effV = s.furnitureRotated ? fItem.spanU : fItem.spanV;
                var fChk = global.AgentIsoRoomFurnitureEngine.computePlacement(
                  hit.u, hit.v, effU, effV, s.roomFurnitures
                );
                if (fChk && fChk.hitExisting) {
                  nextFRect = {
                    u: fChk.hitExisting.u,
                    v: fChk.hitExisting.v,
                    spanU: fChk.hitExisting.spanU,
                    spanV: fChk.hitExisting.spanV,
                    valid: true,
                    isRemove: true
                  };
                } else if (fChk) {
                  nextFRect = {
                    u: fChk.u,
                    v: fChk.v,
                    spanU: fChk.spanU,
                    spanV: fChk.spanV,
                    valid: fChk.valid,
                    isRemove: false
                  };
                }
              }
            }
            var prevFRect = s.hoverFloorRect;
            var fRectChanged =
              (!nextFRect && prevFRect) ||
              (nextFRect && !prevFRect) ||
              (nextFRect && prevFRect && (
                nextFRect.u !== prevFRect.u ||
                nextFRect.v !== prevFRect.v ||
                nextFRect.spanU !== prevFRect.spanU ||
                nextFRect.spanV !== prevFRect.spanV ||
                nextFRect.valid !== prevFRect.valid ||
                nextFRect.isRemove !== prevFRect.isRemove
              ));
            if (fRectChanged) {
              s.hoverFloorRect = nextFRect;
              s.needsRedraw = true;
            }
          } else if (s.decorMode && global.AgentIsoRoomWallDecorEngine) {
            var nextRect = null;
            if (hit && (hit.plane === "wallL" || hit.plane === "wallR")) {
              var hCol = hit.plane === "wallL" ? hit.v : hit.u;
              var dItem = global.AgentIsoRoomWallDecorEngine.getCatalogItem(s.activeDecorId)
                || global.AgentIsoRoomWallDecorEngine.getDefaultDecor();
              if (dItem) {
                var chk = global.AgentIsoRoomWallDecorEngine.computePlacement(
                  hit.plane, hCol, hit.z, dItem.spanW, dItem.spanH, s.roomDecors
                );
                if (chk && chk.hitExisting) {
                  nextRect = {
                    plane: chk.hitExisting.plane,
                    col: chk.hitExisting.col,
                    z: chk.hitExisting.z,
                    spanW: chk.hitExisting.spanW,
                    spanH: chk.hitExisting.spanH,
                    valid: true,
                    isRemove: true
                  };
                } else if (chk) {
                  nextRect = {
                    plane: chk.plane,
                    col: chk.col,
                    z: chk.z,
                    spanW: chk.spanW,
                    spanH: chk.spanH,
                    valid: chk.valid,
                    isRemove: false
                  };
                }
              }
            }
            var prevRect = s.hoverWallRect;
            var rectChanged =
              (!nextRect && prevRect) ||
              (nextRect && !prevRect) ||
              (nextRect && prevRect && (
                nextRect.plane !== prevRect.plane ||
                nextRect.col !== prevRect.col ||
                nextRect.z !== prevRect.z ||
                nextRect.spanW !== prevRect.spanW ||
                nextRect.spanH !== prevRect.spanH ||
                nextRect.valid !== prevRect.valid ||
                nextRect.isRemove !== prevRect.isRemove
              ));
            if (rectChanged) {
              s.hoverWallRect = nextRect;
              s.needsRedraw = true;
            }
          } else if (s.wallpaperMode) {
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
            } else if (s.furnitureMode && global.AgentIsoRoomFurnitureEngine) {
              if (hit && hit.plane === "floor") {
                var resFurn = global.AgentIsoRoomFurnitureEngine.placeOrToggleFurniture(
                  s.char,
                  hit.u,
                  hit.v,
                  s.activeFurnitureId,
                  s.furnitureRotated
                );
                if (resFurn && resFurn.furnitures) {
                  setRoomFurnitures(resFurn.furnitures);
                }
              }
            } else if (s.decorMode && global.AgentIsoRoomWallDecorEngine) {
              if (hit && (hit.plane === "wallL" || hit.plane === "wallR")) {
                var dColIdx = hit.plane === "wallL" ? hit.v : hit.u;
                var resDecor = global.AgentIsoRoomWallDecorEngine.placeOrToggleDecor(
                  s.char,
                  hit.plane,
                  dColIdx,
                  hit.z,
                  s.activeDecorId,
                  s.decorFlipX
                );
                if (resDecor && resDecor.decors) {
                  setRoomDecors(resDecor.decors);
                }
              }
            } else if (s.floorMode && global.AgentIsoRoomFloorEngine) {
              if (hit && hit.plane === "floor") {
                var updatedFloor = global.AgentIsoRoomFloorEngine.toggleTile(
                  s.char,
                  hit.u,
                  hit.v,
                  s.activeFloorId
                );
                setRoomFloor(updatedFloor);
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
        if (!v) {
          setFloorMode(false);
          setSelectedCell(null);
        }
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

    function handleToggleFloorMode() {
      setFloorMode(function (v) {
        if (!v) {
          setWallpaperMode(false);
          setSelectedCell(null);
        }
        return !v;
      });
    }

    function handleClearFloor() {
      if (!global.AgentIsoRoomFloorEngine) return;
      setRoomFloor(global.AgentIsoRoomFloorEngine.clearFloor(char));
    }

    function handleFillAllFloor() {
      if (!global.AgentIsoRoomFloorEngine) return;
      setRoomFloor(global.AgentIsoRoomFloorEngine.fillAllFloor(char, activeFloorId));
    }

    function handleClearDecors() {
      if (!global.AgentIsoRoomWallDecorEngine) return;
      setRoomDecors(global.AgentIsoRoomWallDecorEngine.clearRoomDecors(char));
    }

    function handleClearFurnitures() {
      if (!global.AgentIsoRoomFurnitureEngine) return;
      setRoomFurnitures(global.AgentIsoRoomFurnitureEngine.clearRoomFurnitures(char));
    }

    var floorIcon = createSvgIcon(React, [
      React.createElement("polygon", { key: "p1", points: "12 4 21 9.5 12 15 3 9.5 12 4" }),
      React.createElement("line", { key: "l1", x1: 7.5, y1: 6.75, x2: 16.5, y2: 12.25 }),
      React.createElement("line", { key: "l2", x1: 16.5, y1: 6.75, x2: 7.5, y2: 12.25 }),
      React.createElement("polyline", { key: "p2", points: "3 14.5 12 20 21 14.5" })
    ]);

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

    var arrangeIcon = createSvgIcon(React, [
      React.createElement("path", { key: "p1", d: "M3 10.5L12 3l9 7.5" }),
      React.createElement("path", { key: "p2", d: "M5 9.5V20h14V9.5" }),
      React.createElement("rect", { key: "r1", x: 9.5, y: 13.5, width: 5, height: 6.5, rx: 0.8 })
    ], 15);

    function handleOpenArrangeDrawer() {
      setArrangeMenuOpen(true);
      setDrawerCollapsed(false);
      setSelectedCell(null);
      if (!floorMode && !wallpaperMode && !decorMode && !furnitureMode) {
        if (global.AgentIsoRoomFloorEngine) {
          setFloorMode(true);
          setWallpaperMode(false);
          setDecorMode(false);
          setFurnitureMode(false);
        } else {
          setWallpaperMode(true);
          setFloorMode(false);
          setDecorMode(false);
          setFurnitureMode(false);
        }
      }
    }

    function handleCloseArrangeDrawer() {
      setArrangeMenuOpen(false);
      setDrawerCollapsed(false);
      setFloorMode(false);
      setWallpaperMode(false);
      setDecorMode(false);
      setFurnitureMode(false);
    }

    function handleSelectArrangeCategory(cat) {
      setArrangeMenuOpen(true);
      setDrawerCollapsed(false);
      setSelectedCell(null);
      setFloorMode(cat === "floor");
      setWallpaperMode(cat === "wall");
      setDecorMode(cat === "decor");
      setFurnitureMode(cat === "furniture");
    }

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
              onClick: function () {
                setStudioTab(floorMode ? "floor" : (decorMode ? "decor" : (furnitureMode ? "furniture" : "wall")));
                setStudioOpen(true);
              }
            },
            React.createElement("span", { className: "agent-iso-room-tool-circle" }, scissorsIcon),
            React.createElement("span", { className: "agent-iso-room-tool-label" }, "装潢")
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
        !arrangeMenuOpen &&
        !wallpaperMode &&
        !floorMode &&
        !decorMode &&
        !furnitureMode &&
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
      !uiHidden &&
        !arrangeMenuOpen &&
        React.createElement(
          "div",
          { className: "agent-iso-room-arrange-wrap" },
          React.createElement(
            "button",
            {
              type: "button",
              className: "agent-iso-room-arrange-fab",
              onClick: handleOpenArrangeDrawer
            },
            arrangeIcon,
            React.createElement("span", null, "布置")
          )
        ),
      !uiHidden &&
        arrangeMenuOpen &&
        (function () {
          var activeCat = floorMode ? "floor" : (decorMode ? "decor" : (furnitureMode ? "furniture" : "wall"));
          var isFloorTab = activeCat === "floor";
          var isDecorTab = activeCat === "decor";
          var isFurnTab = activeCat === "furniture";
          var isWallTab = activeCat === "wall";
          var wEngine = global.AgentIsoRoomWallpaperEngine;
          var fEngine = global.AgentIsoRoomFloorEngine;
          var dEngine = global.AgentIsoRoomWallDecorEngine;
          var fnEngine = global.AgentIsoRoomFurnitureEngine;
          var list = isFloorTab
            ? (fEngine && fEngine.getCatalog ? fEngine.getCatalog() : [])
            : (isDecorTab
              ? (dEngine && dEngine.getCatalog ? dEngine.getCatalog() : [])
              : (isFurnTab
                ? (fnEngine && fnEngine.getCatalog ? fnEngine.getCatalog() : [])
                : (wEngine && wEngine.getCatalog ? wEngine.getCatalog() : (wEngine ? wEngine.CATALOG : []))));
          var count = isFloorTab
            ? Object.keys(roomFloor || {}).length
            : (isDecorTab
              ? (roomDecors ? roomDecors.length : 0)
              : (isFurnTab
                ? (roomFurnitures ? roomFurnitures.length : 0)
                : (Object.keys(wallpapers.wallL || {}).length + Object.keys(wallpapers.wallR || {}).length)));

          var foldArrowSvg = React.createElement(
            "svg",
            {
              width: 13,
              height: 13,
              viewBox: "0 0 24 24",
              fill: "none",
              stroke: "currentColor",
              strokeWidth: 2.1,
              strokeLinecap: "round",
              strokeLinejoin: "round",
              style: { transform: drawerCollapsed ? "rotate(0deg)" : "rotate(180deg)", transition: "transform 0.18s ease" }
            },
            React.createElement("polyline", { points: "18 15 12 9 6 15" }),
            React.createElement("polyline", { points: "18 20 12 14 6 20" })
          );

          var plusSvg = React.createElement(
            "svg",
            { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round" },
            React.createElement("line", { x1: 12, y1: 5, x2: 12, y2: 19 }),
            React.createElement("line", { x1: 5, y1: 12, x2: 19, y2: 12 })
          );

          var scopeHouseSvg = React.createElement(
            "svg",
            { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "#5E3F22", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
            React.createElement("path", { d: "M3 10.5L12 3l9 7.5" }),
            React.createElement("path", { d: "M5 9.5V20h14V9.5" })
          );

          return React.createElement(
            "div",
            { className: "agent-iso-room-drawer" },
            React.createElement(
              "div",
              { className: "agent-iso-room-drawer-top" },
              React.createElement(
                "span",
                { className: "agent-iso-room-drawer-scope" },
                scopeHouseSvg,
                React.createElement("span", null, "户内")
              ),
              React.createElement(
                "div",
                { className: "agent-iso-room-drawer-top-acts" },
                (isFloorTab || isWallTab) &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-pill is-warm",
                      onClick: isFloorTab ? handleFillAllFloor : handleFillAllWallpapers
                    },
                    isFloorTab ? "铺满全室" : "铺满双墙"
                  ),
                isDecorTab &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-pill" + (decorFlipX ? " is-warm" : ""),
                      onClick: function () { setDecorFlipX(function (v) { return !v; }); }
                    },
                    decorFlipX ? "镜像：开" : "镜像"
                  ),
                isFurnTab &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-pill" + (furnitureRotated ? " is-warm" : ""),
                      onClick: function () { setFurnitureRotated(function (v) { return !v; }); }
                    },
                    furnitureRotated ? "已转向" : "旋转"
                  ),
                count > 0 &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-pill",
                      onClick: isFloorTab ? handleClearFloor : (isDecorTab ? handleClearDecors : (isFurnTab ? handleClearFurnitures : handleClearWallpapers))
                    },
                    "清空"
                  ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "agent-iso-room-drawer-close",
                    onClick: handleCloseArrangeDrawer,
                    "aria-label": "关闭布置"
                  },
                  "×"
                )
              )
            ),
            React.createElement(
              "div",
              { className: "agent-iso-room-drawer-subtabs" },
              React.createElement(
                "div",
                { className: "agent-iso-room-drawer-tab-list" },
                fEngine &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-subtab" + (isFloorTab ? " is-active" : ""),
                      onClick: function () { handleSelectArrangeCategory("floor"); }
                    },
                    "地板"
                  ),
                wEngine &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-subtab" + (isWallTab ? " is-active" : ""),
                      onClick: function () { handleSelectArrangeCategory("wall"); }
                    },
                    "墙壁"
                  ),
                dEngine &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-subtab" + (isDecorTab ? " is-active" : ""),
                      onClick: function () { handleSelectArrangeCategory("decor"); }
                    },
                    "挂件"
                  ),
                fnEngine &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-drawer-subtab" + (isFurnTab ? " is-active" : ""),
                      onClick: function () { handleSelectArrangeCategory("furniture"); }
                    },
                    "家具"
                  )
              ),
              React.createElement(
                "div",
                { className: "agent-iso-room-drawer-submeta" },
                React.createElement(
                  "span",
                  { className: "agent-iso-room-drawer-hint" },
                  isFloorTab
                    ? ("已铺 " + count + " 格 · 点地面铺/撤")
                    : (isDecorTab
                      ? ("已挂 " + count + " 件 · 点墙挂/点挂件摘")
                      : (isFurnTab ? ("已摆 " + count + " 件 · 点空地放/点家具收") : ("已贴 " + count + " 列 · 点墙面贴/撤")))
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    className: "agent-iso-room-drawer-fold",
                    onClick: function () { setDrawerCollapsed(function (v) { return !v; }); },
                    "aria-label": drawerCollapsed ? "展开材质列表" : "收起材质列表"
                  },
                  foldArrowSvg
                )
              )
            ),
            !drawerCollapsed &&
              React.createElement(
                "div",
                { className: "agent-iso-room-drawer-body" },
                React.createElement(
                  "div",
                  { className: "agent-iso-room-drawer-grid" },
                  list.map(function (item) {
                    var isSel = isFloorTab
                      ? (item.id === activeFloorId)
                      : (isDecorTab
                        ? (item.id === activeDecorId)
                        : (isFurnTab ? (item.id === activeFurnitureId) : (item.id === activeWallpaperId)));
                    var boxCls = "agent-iso-room-item-box" + ((isDecorTab || isFurnTab) ? " is-decor" : (!isFloorTab && !(item.spanCols > 1) ? " is-wall-strip" : ""));
                    var badgeText = isSel
                      ? "使用中"
                      : (isDecorTab
                        ? (item.spanW + "×" + item.spanH)
                        : (isFurnTab ? (item.spanU + "×" + item.spanV) : (item.isCustom ? "自制" : "内置")));
                    return React.createElement(
                      "button",
                      {
                        key: item.id,
                        type: "button",
                        className: "agent-iso-room-item-card" + (isSel ? " is-selected" : ""),
                        onClick: function () {
                          if (isFloorTab) setActiveFloorId(item.id);
                          else if (isDecorTab) {
                            setActiveDecorId(item.id);
                            setDecorFlipX(Boolean(item.flipX));
                          } else if (isFurnTab) {
                            setActiveFurnitureId(item.id);
                            setFurnitureRotated(false);
                          } else setActiveWallpaperId(item.id);
                        }
                      },
                      React.createElement(
                        "span",
                        { className: boxCls },
                        React.createElement("img", { src: item.src, alt: item.shortName }),
                        React.createElement(
                          "span",
                          { className: "agent-iso-room-item-badge" + (isSel ? "" : " is-muted") },
                          badgeText
                        ),
                        item.isCustom &&
                          React.createElement(
                            "span",
                            {
                              className: "agent-iso-room-item-del",
                              onClick: function (ev) {
                                ev.stopPropagation();
                                if (isFloorTab && fEngine) {
                                  fEngine.removeCustomFloor(item.id);
                                  setCatalogTick(function (t) { return t + 1; });
                                  if (activeFloorId === item.id) {
                                    var defF = fEngine.getDefaultFloor();
                                    setActiveFloorId(defF ? defF.id : "");
                                  }
                                } else if (isDecorTab && dEngine) {
                                  dEngine.removeCustomDecor(item.id);
                                  setCatalogTick(function (t) { return t + 1; });
                                  if (activeDecorId === item.id) {
                                    var defD = dEngine.getDefaultDecor();
                                    setActiveDecorId(defD ? defD.id : "");
                                  }
                                } else if (isFurnTab && fnEngine) {
                                  fnEngine.removeCustomFurniture(item.id);
                                  setCatalogTick(function (t) { return t + 1; });
                                  if (activeFurnitureId === item.id) {
                                    var defFn = fnEngine.getDefaultFurniture();
                                    setActiveFurnitureId(defFn ? defFn.id : "");
                                  }
                                } else if (isWallTab && wEngine) {
                                  wEngine.removeCustomWallpaper(item.id);
                                  setCatalogTick(function (t) { return t + 1; });
                                  if (activeWallpaperId === item.id) {
                                    setActiveWallpaperId(wEngine.getDefaultWallpaper().id);
                                  }
                                }
                              }
                            },
                            "×"
                          )
                      ),
                      React.createElement("span", { className: "agent-iso-room-item-name" }, item.shortName)
                    );
                  }),
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      className: "agent-iso-room-item-card",
                      onClick: function () {
                        setStudioTab(activeCat);
                        setStudioOpen(true);
                      }
                    },
                    React.createElement(
                      "span",
                      { className: "agent-iso-room-item-box agent-iso-room-item-add" },
                      plusSvg,
                      React.createElement("span", null, "自定义")
                    ),
                    React.createElement(
                      "span",
                      { className: "agent-iso-room-item-name" },
                      isFloorTab ? "上传地板" : (isDecorTab ? "上传挂件" : (isFurnTab ? "上传家具" : "上传墙纸"))
                    )
                  )
                )
              )
          );
        })(),
      studioOpen &&
        React.createElement(
          "div",
          { className: "agent-iso-room-studio-frame-wrap" },
          React.createElement("iframe", {
            className: "agent-iso-room-studio-iframe",
            src: "密探私室-墙纸工坊.html?tab=" + studioTab + "&v=1795720000638",
            title: "密探私室装潢工坊"
          })
        )
    );
  }

  // 轻量覆盖原密探私室弹窗组件（Milvus/app.min.js 保持 0 改动）
  global.Agent25DPrivateRoomModal = AgentIsoPrivateRoomModal;
})(typeof window !== "undefined" ? window : globalThis);

