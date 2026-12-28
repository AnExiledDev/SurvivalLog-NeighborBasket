// Neighbor Basket's web half. Runs in Root.html, the document every game page iframe sits in. While the neighbor's
// basket is open it lays the basket station over the inventory page: every storage at home and the bag on the left,
// the items at hand in the middle, and on the right the basket with her wishes, weight, progress and buttons. A "Game
// screen" button hides it until the basket is opened again. It also adds the Neighbor app to the phone, and an alert
// line to the game's Rescue panel. Talks to the plugin through "slmod|neighborbasket|<verb>" messages sent with
// Exiled's Toolkit's page API (window.ExiledToolkit) and is driven by window.__slneighborbasket.
(function () {
  if (window.__slneighborbasket) return;

  var PREFIX = 'slmod|neighborbasket|';
  var BUSY_TIMEOUT_MS = 4000;
  var STATION_ID = 'slnb-station';
  var OPEN_ID = 'slnb-station-open';
  var STATION_STYLE_ID = 'slnb-style';
  // The name the station is handed to the Toolkit's UI size with, the one the UiScale setting uses.
  var UI_SIZE_NAME = 'NeighborBasket';
  var STATION_REFRESH_MS = 1000;
  var FIRST_ASK_MS = 300;
  var AFTER_MOVE_MS = 250;
  // How long an opening station waits for its first answer before it lets the game's screen show.
  var LOADING_MS = 3000;
  // How long a fill's planned stacks show as landing without an answer.
  var FILL_SHOW_MS = 3000;
  // One basket cell on screen, and the gap between cells.
  var CELL = 70;
  var PITCH = 74;
  // At a bigger UI size the station is shrunk until a box this big still fits the screen, so its panes never squeeze
  // together: the three panes side by side with the take-from list at its narrowest comfortable width, and the basket
  // pane's height besides its grid, which the grid's rows add to. Both are in the station's px; the box's style
  // adds the station's padding.
  var FIT_WIDTH = 1352;
  var BASKET_EXTRA = 540;
  // The basket pane's narrowest width, and what it adds to its grid's width (its padding and a scrollbar).
  var BASKET_WIDTH = 440;
  var BASKET_PAD = 40;
  // The item list's narrowest width.
  var LIST_WIDTH = 440;
  // A basket taller or wider than this scrolls in its pane instead of making the whole station smaller.
  var FIT_ROWS = 6;
  var FIT_COLS = 10;
  // The rows its grid keeps in view however short the screen, and the room a scrollbar takes.
  var MIN_ROWS = 2;
  var SCROLLBAR = 6;
  var APP_CLASS = 'slnb-app';
  var SCREEN_CLASS = 'slnb-phone';
  var PHONE_STYLE_ID = 'slnb-phone-style';
  var APP_REFRESH_MS = 5000;
  // The phone log's lines drawn when it opens, then per frame after that.
  var PHONE_FIRST = 30;
  var PHONE_CHUNK = 40;
  // The station's list rows drawn with the rest of the station, then per frame after that.
  var LIST_FIRST = 48;
  var LIST_CHUNK = 48;
  var PHONE_PAGE = /PhoneSMS\.html/;
  var CHASE_FRAMES = 120;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  // A basket: the body and its handle.
  var BASKET_STROKES = ['M4 10h16l-2 9H6z', 'M8 10l4-6 4 6', 'M9 13v3', 'M15 13v3'];

  var settings = { fill: true, callBack: false, putAway: false, app: true, fillLabel: 'Fill', fillTitle: '', callBackLabel: 'Call back', callBackTitle: '', putAwayLabel: 'To storage', putAwayTitle: '', appLabel: 'Neighbor' };
  var phone = { screen: null, data: null, refreshAt: 0 };
  // The station's data from the plugin and the player's own choices in it, for the one basket opening under way
  // (isOpen, in doc). isOff is the Game screen button; it lasts until the basket closes. isGuess is set while the
  // station shows a move the plugin has not answered yet. version counts what changed the drawing.
  var station = {
    data: null, labels: null, byId: {}, names: {}, state: null, isOpen: false, doc: null, askAt: 0, isOff: false, isDead: false, isGuess: false,
    sel: 'all', kind: '', filt: '', query: '', order: null, orderSet: {}, orderKey: '', seen: {}, version: 0, filling: 0, waitSince: 0, hovered: null,
    listKey: null, listShown: LIST_FIRST, listCount: 0, tip: ''
  };
  // The Toolkit's page API (window.ExiledToolkit). The game can run its script after this one, so this stays null
  // until it has; the station, phone and HUD checks and the messages to the plugin start then.
  var etk = null;
  var isBusy = false;
  var busyTimer = 0;
  var hasReportedAccess = false;
  // Whether the plugin was last told the station's search box has the keyboard.
  var isTyping = false;
  var hasReportedState = false;

  // Every class is prefixed so the rules of the inventory page (it has a .cell, .row and .btn too) never reach in.
  var STATION_STYLE = [
    '#' + STATION_ID + '{position:fixed;inset:0;z-index:900;display:none;box-sizing:border-box;padding:3vh 2vw;align-items:center;justify-content:center;background:#0c0a08f2}',
    '#' + STATION_ID + ' .nbs-fit{position:absolute;left:0;top:0;visibility:hidden;pointer-events:none}',
    '.nbs-win{width:100%;height:100%;max-height:940px}',
    '.nbs-stats{display:flex;flex-wrap:wrap;flex:none;gap:8px;padding:8px 14px;border-bottom:1px solid #ffffff1c;background:#211b16}',
    '.nbs-stats .ex-fig{height:auto;min-height:32px;padding:4px 12px;white-space:normal}',
    '.nbs-stats .ex-fig b{font-size:14px}',
    // ----- Places -----
    '.nbs-side{width:236px}',
    '.nbs-side .ex-scroll{display:flex;flex-direction:column;gap:4px}',
    '.nbs-place{flex:none;background:transparent}',
    '.nbs-place.on,.nbs-place.on:hover{background:#51442f}',
    '.nbs-place span{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.2}',
    '.nbs-place em{flex:none;padding:0 6px;border-radius:8px;background:#ffc933;color:#17110a;font-size:11px;font-style:normal;font-weight:700;line-height:16px}',
    '.nbs-place em:empty{display:none}',
    '.nbs-place b{flex:none;min-width:20px;color:#a9a196;font-size:12px;font-weight:400;text-align:right}',
    '.nbs-place.none{opacity:.5}',
    '.nbs-group{flex:none;padding:6px 8px 2px;color:#a9a196;font-size:12px}',
    // ----- Items at hand -----
    // One column of items stays in view next to a very wide basket.
    '.nbs-main{min-width:' + LIST_WIDTH + 'px}',
    '.nbs-bar{display:flex;align-items:center;flex:none;flex-wrap:wrap;gap:8px}',
    '.nbs-bar .ex-find{flex:1 1 180px;margin:0}',
    '.nbs-bar svg{width:16px;height:16px;flex:none;color:#a9a196}',
    '.nbs-bar .ex-chips{flex:0 1 auto;min-width:0}',
    '.nbs-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(268px,1fr));align-content:start;gap:6px;padding-bottom:10px}',
    '.nbs-list .ex-more,.nbs-list .ex-note{grid-column:1/-1}',
    '.nbs-item{min-height:58px;padding:6px 10px 6px 8px;border-left:3px solid transparent;background:#211b16;contain:content}',
    '.nbs-item.want{border-left-color:#ffc933}',
    '.nbs-item.no,.nbs-item.gone{opacity:.45}',
    '.nbs-item>img{width:42px;height:42px}',
    '.nbs-text{flex:1;min-width:0}',
    '.nbs-text b{display:block;font-weight:600;line-height:1.25;overflow-wrap:anywhere}',
    '.nbs-text small{display:flex;flex-wrap:wrap;column-gap:8px;color:#a9a196;font-size:12px;line-height:1.3}',
    '.nbs-text small>*:empty{display:none}',
    '.nbs-num{flex:none;text-align:right;line-height:1.3}',
    '.nbs-num b{display:block;font-size:14px}',
    '.nbs-num i{color:#74d162;font-size:12px;font-style:normal;font-weight:700}',
    // ----- The basket -----
    '.nbs-basketpane{flex:0 1 ' + BASKET_WIDTH + 'px;min-width:300px;gap:8px;padding:10px 14px 12px}',
    '.nbs-bscroll{flex:0 1 auto;margin:0 auto;max-width:100%;overflow:auto}',
    '.nbs-bscroll::-webkit-scrollbar{width:6px;height:6px}',
    '.nbs-bscroll::-webkit-scrollbar-thumb{background:#5a4d3e;border-radius:3px}',
    '.nbs-basket{position:relative}',
    '.nbs-cell{position:absolute;display:flex;align-items:center;justify-content:center;width:' + CELL + 'px;height:' + CELL + 'px;border:1px solid #ffffff14;border-radius:8px;background:#17130f}',
    '.nbs-cell.item{z-index:1;border:2px solid #5a5650;background:#0f0c0a;cursor:pointer}',
    '.nbs-cell.item:hover{background:#40372d}',
    '.nbs-cell.want{border-color:#ffc933}',
    '.nbs-cell.ghost{z-index:1;border:2px dashed #4f8e43;background:transparent}',
    '.nbs-cell.ghost img{opacity:.35}',
    '.nbs-cell.landing{z-index:1;border:2px solid #74d162;background:#0f0c0a}',
    '.nbs-cell img{object-fit:contain}',
    '.nbs-cell em{position:absolute;right:2px;bottom:2px;padding:0 4px;border-radius:5px;background:#14161a;font-size:12px;font-style:normal;font-weight:700;line-height:16px}',
    '.nbs-cell em:empty{display:none}',
    '.nbs-under{display:flex;flex-direction:column;flex:0 1000 auto;gap:8px;min-height:120px;overflow-y:auto}',
    '.nbs-under::-webkit-scrollbar{width:6px}',
    '.nbs-under::-webkit-scrollbar-thumb{background:#5a4d3e;border-radius:3px}',
    '.nbs-wishes{display:grid;flex:none;gap:4px}',
    '.nbs-wish{min-height:32px;padding:4px 10px;background:#211b16}',
    '.nbs-wish.on,.nbs-wish.on:hover{background:#51442f}',
    '.nbs-wish i{flex:none;width:16px;height:16px;border:2px solid #5a5650;border-radius:9px}',
    '.nbs-wish.hit i{border-color:#74d162;background:#74d162}',
    '.nbs-wish span{flex:1;min-width:0;font-weight:600;line-height:1.2;overflow-wrap:anywhere}',
    '.nbs-wish small{flex:none;color:#a9a196;font-size:12px}',
    '.nbs-wish u{flex:none;padding:0 6px;border-radius:8px;background:#ffb02e;color:#17110a;font-size:11px;font-weight:700;line-height:16px;text-decoration:none}',
    '.nbs-meter{flex:none}',
    '.nbs-meter>div:first-child{display:flex;align-items:baseline;gap:8px;margin-bottom:4px}',
    '.nbs-meter span{color:#a9a196;font-size:12px}',
    '.nbs-meter b{flex:1}',
    '.nbs-meter em{font-size:12px;font-style:normal}',
    '.nbs-meter .ex-bar{position:relative;height:6px}',
    '.nbs-meter .ex-bar i{position:absolute;inset:0;background:#c9a46a}',
    '.nbs-meter .ex-bar.gain i{background:#74d162}',
    '.nbs-meter .ex-bar.gain i+i{background:#ffc933}',
    '.nbs-meter .ex-bar.warn i{background:#ffb02e}',
    '.nbs-meter .ex-bar.bad i{background:#ff6b57}',
    '.nbs-btns{display:flex;flex-wrap:wrap;flex:none;gap:6px}',
    '.nbs-btns .ex-btn{flex:1 1 auto;height:34px}',
    '.nbs-send{flex:none;width:100%}',
    '.nbs-tip{position:fixed;z-index:950;max-width:300px;padding:8px 10px;border:1px solid #ffffff1c;border-radius:8px;background:#2c251e;font-size:12px;pointer-events:none}',
    '.nbs-tip b{display:block;font-size:13px}',
    '#' + OPEN_ID + '{position:fixed;right:24px;top:18px;z-index:900;display:none;height:34px;padding:0 14px;border:0;border-radius:9px;background:#ffc933;color:#17110a;font:700 13px "Noto Sans SC","Microsoft YaHei",sans-serif;cursor:pointer}',
    '#' + OPEN_ID + ':hover{background:#ffd968}'
  ].join('\n');

  function send(message) {
    if (etk) etk.send(PREFIX, message);
  }

  // The game sends typed keys to the web UI only while it is told a text box has focus, as its own search boxes tell
  // it; without that the search box takes focus and nothing typed reaches it. Checked when focus moves and with every
  // station check, since the station closing with the basket takes the box away without a blur.
  function syncTyping(doc) {
    var field = doc && doc.activeElement;
    var node = field && field.closest && field.closest('#' + STATION_ID);
    var typing = !!node && node.style.display !== 'none' && String(field.tagName).toUpperCase() === 'INPUT';

    if (typing === isTyping) return;

    isTyping = typing;
    send('focus|' + (typing ? '1' : '0'));
  }

  // One button press at a time; the plugin's answer (after its Toolkit toast) frees it, and the timer frees it anyway.
  function press(verb) {
    if (isBusy) return;

    isBusy = true;
    clearTimeout(busyTimer);
    busyTimer = setTimeout(function () { isBusy = false; }, BUSY_TIMEOUT_MS);
    send(verb);
  }

  function status() {
    isBusy = false;
    clearTimeout(busyTimer);
  }

  function setup(next) {
    settings = next || settings;
    isBusy = false;
    station.version++;
    removeApps();
  }

  // The basket panel's Vue state; a game update could rename it, so a failure keeps the station hidden and is
  // reported once. A page that is still loading has no app yet and is simply not the basket. Her wish chips, progress
  // and the basket's kg come from the game's panel.
  function basketState(doc) {
    var state = { isBasket: false, setup: null, wish: null, maxKg: 0, usedKg: 0 };
    var app = doc.getElementById('app');

    if (!app || !app._vnode || !app._vnode.component) return state;

    try {
      var setup = app._vnode.component.setupState;

      state.isBasket = !!setup.isBasket;
      state.setup = setup;
      state.wish = setup.basketWish || null;
    } catch (e) {
      if (!hasReportedState) send('diag|cannot read the basket panel state, the station stays hidden: ' + e);
      hasReportedState = true;

      return state;
    }

    try {
      var bag = typeof state.setup.getBag === 'function' ? state.setup.getBag('B') : state.setup.bagB;
      var max = Number(bag.maxWeight);
      var used = Number(bag.currentWeight);

      if (isFinite(max) && isFinite(used) && max > 0) {
        state.maxKg = max;
        state.usedKg = used;
      }
    } catch (e) {}

    return state;
  }

  function num(value) {
    var n = Number(value);

    return isFinite(n) ? n : 0;
  }

  // The plugin weighs in the game's units; the panel's max kg converts them.
  function kgOf(units, state) {
    var data = station.data;

    if (!data || !state || !(data.max > 0) || !(state.maxKg > 0)) return '';

    return (units * state.maxKg / data.max).toFixed(1) + ' kg';
  }

  function placeName(id) {
    return station.names[id] || '';
  }

  // The stacks in the chosen place ("all" is every storage, without the bag), before the wanted filter and search. A wish
  // she has, once picked, shows that kind from everywhere, the bag included.
  function inScope() {
    var data = station.data;

    return data.items.filter(function (item) {
      if (station.kind) return String(item.c) === station.kind;

      return station.sel === 'all' ? item.owner !== data.bag : String(item.owner) === station.sel;
    });
  }

  function filterOf(scope) {
    if (station.filt) return station.filt;

    return scope.some(function (item) { return item.wanted; }) ? 'wanted' : 'all';
  }

  // Info Pack draws its own item tooltip on any element tagged data-slip-item, and data-slip-note adds a line under
  // the name; when it is there, our rows carry the tags and our own tip stays hidden.
  function infoTags() {
    var pack = window.__slinfopack;

    return pack && pack.tags && pack.tags.indexOf ? pack.tags : [];
  }

  function hasInfoTip(item) {
    return !!item.cfg && infoTags().indexOf('item') >= 0;
  }

  // The progress one item and the whole stack add now. The first of a wished kind also brings its bonus; past that
  // every item adds the same.
  function gainText(item) {
    var labels = station.data.labels;

    if (item.g1 === undefined || !(item.g1 > 0)) return '';

    return item.q > 1 ? labels.each.replace('{0}', item.g1).replace('{1}', item.gs).replace('{2}', item.q) : labels.one.replace('{0}', item.g1);
  }

  function itemById(id) {
    return station.byId[id] || null;
  }

  function look() { return window.ExiledLook; }

  // Two parts of one line, joined by the line the plugin sends in the game language: "Tier 3, drops in 5 h".
  function clause(line, first, second) {
    return line.replace(/\{(\d)\}/g, function (token, slot) { return slot === '0' ? first : second; });
  }

  // Makes a node inside parent.
  function add(parent, tag, className, text) {
    return parent.appendChild(look().el(parent.ownerDocument, tag, className, text));
  }

  function drawing(paths) {
    return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#c9a46a" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="' + paths + '"/></svg>');
  }

  // Many storages have no picture in the game's furniture table, so those show a plain box.
  var BOX_ICON = drawing('M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8');
  var ALL_ICON = drawing('M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z');
  var BAG_ICON = drawing('M7 9a5 5 0 0 1 10 0v11H7zM10 5V3h4v2M9 14h6v6H9z');

  function button(parent, act, className) {
    var node = add(parent, 'button', className);

    node.setAttribute('data-act', act);

    return node;
  }

  function meter(parent) {
    var node = add(parent, 'div', 'nbs-meter');
    var line = add(node, 'div');

    node.nbsLabel = add(line, 'span');
    node.nbsValue = add(line, 'b');
    node.nbsNote = add(line, 'em');
    node.nbsBar = add(node, 'div', 'ex-bar');
    add(node.nbsBar, 'i');

    return node;
  }

  // Builds the window once per page. Every draw after that only writes what changed.
  function buildStation(node) {
    var doc = node.ownerDocument;
    var s = node.__slots = {};
    var win = add(node, 'div', 'ex-ui ex-win nbs-win');
    var head = add(win, 'div', 'ex-head');

    add(head, 'div', 'ex-logo').appendChild(basketGlyph(doc));

    var titles = add(head, 'div');

    s.title = add(titles, 'div', 'ex-title');
    s.day = add(titles, 'div', 'ex-sub');
    add(head, 'div', 'ex-gap');
    s.game = button(head, 'game', 'ex-btn');
    s.close = button(head, 'close', 'ex-x');
    s.close.textContent = '\u00d7';
    s.stats = add(win, 'div', 'nbs-stats');

    var cols = add(win, 'div', 'ex-cols');
    var side = add(cols, 'div', 'ex-side nbs-side');

    s.srctitle = add(side, 'div', 'ex-h');
    s.places = add(side, 'div', 'ex-scroll');
    // A picture the game has no file for.
    s.places.addEventListener('error', function (e) { if (e.target.src !== BOX_ICON) e.target.src = BOX_ICON; }, true);

    var main = add(cols, 'div', 'ex-main nbs-main');
    var bar = add(main, 'div', 'nbs-bar');
    var find = add(bar, 'div', 'ex-find');

    find.appendChild(strokes(doc, ['M15.5 15.5L20 20', 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13z']));
    node.__input = add(find, 'input');
    node.__input.setAttribute('data-q', '1');
    s.scope = add(bar, 'div', 'ex-chips');
    s.list = add(main, 'div', 'ex-scroll nbs-list');

    var pane = node.__bpane = add(cols, 'div', 'ex-det nbs-basketpane');

    s.btitle = add(pane, 'div', 'ex-h');
    s.bname = add(s.btitle, 'span');
    s.bsub = add(s.btitle, 'em');
    node.__bscroll = add(pane, 'div', 'nbs-bscroll');
    s.grid = add(node.__bscroll, 'div', 'nbs-basket');
    s.takehint = add(pane, 'div', 'ex-soft');

    var under = add(pane, 'div', 'nbs-under');

    s.wishtitle = add(under, 'div', 'ex-h');
    s.wishes = add(under, 'div', 'nbs-wishes');
    s.pending = add(under, 'div', 'ex-soft');
    s.satiety = meter(under);
    s.satietyHint = add(under, 'div', 'ex-soft');
    s.progress = meter(under);
    s.progress.nbsBar.className = 'ex-bar gain';
    add(s.progress.nbsBar, 'i');
    s.weight = meter(under);
    s.plan = add(under, 'div', 'ex-soft');
    add(pane, 'div', 'ex-gap');
    s.btns = add(pane, 'div', 'nbs-btns');
    s.fill = button(s.btns, 'fill', 'ex-btn');
    s.takeall = button(s.btns, 'takeall', 'ex-btn');
    s.putaway = button(s.btns, 'putaway', 'ex-btn');
    s.breakdown = button(s.btns, 'breakdown', 'ex-btn');
    s.callback = button(s.btns, 'callback', 'ex-btn');
    s.warn = add(pane, 'div', 'ex-bad');
    s.send = button(pane, 'send', 'ex-go nbs-send');

    s.say = add(add(win, 'div', 'ex-foot'), 'div', 'ex-gap');
    node.__tip = add(node, 'div', 'ex-ui nbs-tip');
    node.__tip.style.display = 'none';
    node.__fit = add(node, 'div', 'nbs-fit');

    look().grow(s.list, function () {
      if (!station.data || station.listShown >= station.listCount) return;

      station.listShown += LIST_CHUNK;
      station.version++;
      draw(doc, node);
    });
  }

  function strokes(doc, paths) {
    var svg = doc.createElementNS(SVG_NS, 'svg');

    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    paths.forEach(function (d) {
      var path = doc.createElementNS(SVG_NS, 'path');

      path.setAttribute('d', d);
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    });

    return svg;
  }

  function basketGlyph(doc) { return strokes(doc, BASKET_STROKES); }

  function makePlace(doc) {
    return function (item) {
      if (item.group) return look().el(doc, 'div', 'nbs-group');

      var node = look().el(doc, 'div', 'ex-row act nbs-place');

      node.nbsIcon = add(node, 'img');
      node.nbsName = add(node, 'span');
      node.nbsWant = add(node, 'em');
      node.nbsCount = add(node, 'b');

      return node;
    };
  }

  function updatePlace(node, item) {
    var L = look();

    if (item.group) {
      L.text(node, item.group);

      return;
    }

    L.cls(node, 'ex-row act nbs-place' + (station.sel === item.key ? ' on' : '') + (item.count ? '' : ' none'));
    L.attr(node, 'data-p', item.key);
    L.img(node.nbsIcon, item.icon);
    L.text(node.nbsName, item.name);
    L.text(node.nbsWant, item.want || '');
    L.text(node.nbsCount, item.count);
  }

  function drawPlaces(doc, node) {
    var data = station.data;
    var labels = data.labels;
    var counts = {};
    var wants = {};
    var storageN = 0;
    var storageWant = 0;

    data.items.forEach(function (item) {
      counts[item.owner] = (counts[item.owner] || 0) + 1;

      if (item.wanted) wants[item.owner] = (wants[item.owner] || 0) + 1;

      if (item.owner !== data.bag) {
        storageN++;
        if (item.wanted) storageWant++;
      }
    });

    var rows = [{ key: 'g1', group: labels.storage }, { key: 'all', name: labels.allStorage, icon: ALL_ICON, count: storageN, want: storageWant }];

    data.places.forEach(function (p) {
      if (p.id !== data.bag) rows.push({ key: String(p.id), name: p.name, icon: p.ic || BOX_ICON, count: counts[p.id] || 0, want: wants[p.id] });
    });

    if (data.bag) rows.push({ key: 'g2', group: labels.onYou }, { key: String(data.bag), name: labels.bag, icon: BAG_ICON, count: counts[data.bag] || 0, want: wants[data.bag] });

    look().list(node.__slots.places, rows, function (row) { return row.key; }, makePlace(doc), updatePlace);
  }

  function makeItem(doc) {
    return function (item) {
      if (item.note) return look().el(doc, 'div', 'ex-note');

      var node = look().el(doc, 'div', 'ex-row act nbs-item');

      node.nbsIcon = add(node, 'img');

      var text = add(node, 'div', 'nbs-text');

      node.nbsName = add(text, 'b');

      var small = add(text, 'small');

      node.nbsWhere = add(small, 'span');
      node.nbsSize = add(small, 'span');
      node.nbsKg = add(small, 'span');

      var numbers = add(node, 'div', 'nbs-num');

      node.nbsCount = add(numbers, 'b');
      node.nbsGain = add(numbers, 'i');

      return node;
    };
  }

  function tagInfo(node, item) {
    var L = look();
    var has = !item.gone && hasInfoTip(item);
    var note = has && infoTags().indexOf('note') >= 0 ? gainText(item) : '';

    L.attr(node, 'data-slip-item', has ? item.cfg : null);
    L.attr(node, 'data-slip-note', note || null);
  }

  function updateItem(node, item) {
    var L = look();

    if (item.note) {
      L.text(node, item.note);

      return;
    }

    L.cls(node, 'ex-row nbs-item' + (item.gone ? ' gone' : ' act') + (item.no ? ' no' : '') + (item.wanted ? ' want' : ''));
    L.attr(node, 'data-add', item.gone ? null : item.id);
    tagInfo(node, item);
    L.img(node.nbsIcon, item.ic);
    L.text(node.nbsName, item.n);
    L.text(node.nbsWhere, !item.gone && station.sel === 'all' ? placeName(item.owner) : '');
    L.text(node.nbsSize, item.gone ? '' : item.w + 'x' + item.h);
    L.text(node.nbsKg, item.gone ? '' : kgOf(item.kg, station.state));
    L.text(node.nbsCount, 'x' + (item.gone ? 0 : item.q));
    L.text(node.nbsGain, item.g1 > 0 ? '+' + item.g1 : '');
  }

  function makeChip(doc) {
    return function () {
      var node = look().el(doc, 'button', 'ex-chip');

      node.nbsName = add(node, 'span');
      node.nbsCount = add(node, 'b');

      return node;
    };
  }

  function updateChip(node, chip) {
    look().cls(node, 'ex-chip' + (chip.on ? ' on' : ''));
    look().attr(node, 'data-f', chip.key);
    look().text(node.nbsName, chip.name);
    look().text(node.nbsCount, chip.count);
  }

  function drawItems(doc, node) {
    var labels = station.data.labels;
    var s = node.__slots;
    var scope = inScope();
    var filt = filterOf(scope);
    // Every typed word has to be in the name, in any order, so a stray space hides nothing.
    var words = station.query.toLowerCase().split(/\s+/).filter(Boolean);
    var wantN = 0;
    var visible = scope.filter(function (item) {
      if (item.wanted) wantN++;
      if (filt === 'wanted' && !item.wanted) return false;
      if (!words.length) return true;

      var name = String(item.n).toLowerCase();

      return words.every(function (w) { return name.indexOf(w) >= 0; });
    });
    var rows = steady(visible, station.sel + '|' + station.kind + '|' + filt + '|' + station.query);

    if (station.listKey !== station.orderKey) {
      station.listKey = station.orderKey;
      station.listShown = LIST_FIRST;
      s.list.scrollTop = 0;
    }

    station.listCount = rows.length;

    var shown = rows.length ? rows.slice(0, station.listShown) : [{ note: filt === 'wanted' ? labels.nothingWanted : labels.nothing }];

    look().list(s.list, shown, function (item) { return item.note ? 'note' : item.gone ? item.k : rowKey(item); }, makeItem(doc), updateItem);
    look().list(s.scope, [{ key: 'wanted', name: labels.sheWants, count: wantN, on: filt === 'wanted' }, { key: 'all', name: labels.everything, count: scope.length, on: filt === 'all' }],
      function (chip) { return chip.key; }, makeChip(doc), updateChip);
    look().attr(node.__input, 'placeholder', labels.search);
  }

  function makeCell(doc) {
    return function (cell) {
      var node = look().el(doc, 'div', 'nbs-cell');

      if (cell.item) {
        node.nbsIcon = add(node, 'img');
        node.nbsCount = add(node, 'em');
      }

      return node;
    };
  }

  function px(value) { return value + 'px'; }

  function updateCell(node, cell) {
    var L = look();
    var item = cell.item;
    var width = (item ? item.w : 1) * PITCH - (PITCH - CELL);
    var height = (item ? item.h : 1) * PITCH - (PITCH - CELL);
    var at = [cell.x, cell.y, width, height].join();

    if (node.nbsAt !== at) {
      node.nbsAt = at;
      node.style.left = px(cell.x * PITCH);
      node.style.top = px(cell.y * PITCH);
      node.style.width = px(width);
      node.style.height = px(height);

      if (item) node.nbsIcon.style.width = node.nbsIcon.style.height = px(Math.max(16, Math.min(width, height) - 14));
    }

    if (!item) return;

    L.cls(node, 'nbs-cell ' + cell.kind);
    L.attr(node, 'data-take', cell.isIn ? item.id : null);
    tagInfo(node, cell.isIn ? item : { gone: true });
    L.img(node.nbsIcon, item.ic);
    L.text(node.nbsCount, cell.count > 1 ? cell.count : '');
  }

  // While a fill is on its way, its planned stacks show solid in their cells; the plugin's answer replaces them with
  // what really went in.
  function drawGrid(doc, node, isFilling) {
    var data = station.data;
    var labels = data.labels;
    var s = node.__slots;
    var cols = data.cols || 5;
    var rows = data.gridRows || 3;
    var cells = [];
    var used = 0;

    for (var c = 0; c < cols * rows; c++) cells.push({ key: 'c' + c, x: c % cols, y: Math.floor(c / cols) });

    data.basket.forEach(function (item) {
      used += item.w * item.h;
      cells.push({ key: 'i' + item.id, item: item, x: item.x, y: item.y, count: item.q, isIn: true, kind: 'item' + (item.wanted ? ' want' : '') });
    });

    // Where Fill would put each stack, drawn faintly in the free cells.
    (data.picks || []).forEach(function (pick) {
      var item = itemById(pick.id);

      if (item) cells.push({ key: 'g' + pick.id, item: item, x: pick.x, y: pick.y, count: pick.q || item.q, kind: isFilling ? 'landing' : 'ghost' });
    });

    var size = cols + 'x' + rows;

    if (s.grid.nbsSize !== size) {
      s.grid.nbsSize = size;
      s.grid.style.width = px(cols * PITCH - (PITCH - CELL));
      s.grid.style.height = px(rows * PITCH - (PITCH - CELL));
      // A wider basket widens its pane, as far as the item list leaves room; past that, and past the screen's height,
      // the grid scrolls in its own box, which keeps two rows in view.
      node.__bpane.style.flexBasis = px(paneWidth(cols));
      node.__bscroll.style.minHeight = px(Math.min(rows, MIN_ROWS) * PITCH - (PITCH - CELL) + SCROLLBAR);
      node.__bscroll.scrollTop = 0;
      node.__bscroll.scrollLeft = 0;
      // A basket with more rows or columns needs more room, so on a small screen it shows at a smaller UI size, up
      // to a point; a bigger basket scrolls instead.
      node.__fit.style.width = 'calc(' + (FIT_WIDTH - BASKET_WIDTH + paneWidth(Math.min(cols, FIT_COLS))) + 'px + 4vw)';
      node.__fit.style.height = 'calc(' + fitHeight(Math.min(rows, FIT_ROWS)) + 'px + 6vh)';
    }

    look().list(s.grid, cells, function (cell) { return cell.key; }, makeCell(doc), updateCell);
    look().text(s.bname, labels.basket);
    look().text(s.bsub, labels.cells.replace('{0}', used).replace('{1}', cols * rows));
    look().text(s.takehint, labels.takeHint);
    look().show(s.takehint, data.basket.length && !data.away);
  }

  function upper(text) {
    var value = String(text || '');

    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function makeWish(doc) {
    return function () {
      var node = look().el(doc, 'div', 'ex-row act nbs-wish');

      add(node, 'i');
      node.nbsName = add(node, 'span');
      node.nbsTrouble = add(node, 'u');
      node.nbsHave = add(node, 'small');

      return node;
    };
  }

  function updateWish(node, row) {
    var L = look();

    L.cls(node, 'ex-row nbs-wish act' + (row.hit ? ' hit' : '') + (row.on ? ' on' : ''));
    L.attr(node, 'data-w', row.key);
    L.text(node.nbsName, upper(row.name));
    L.text(node.nbsTrouble, row.trouble);
    L.show(node.nbsTrouble, !!row.trouble);
    L.text(node.nbsHave, row.have);
    L.cls(node.nbsHave, row.isNone && !row.hit ? 'ex-bad' : '');
  }

  // What she wants, each with whether the basket has some and how many the player has to give.
  function wishRows(wish) {
    var data = station.data;
    var labels = data.labels;
    var wishes = data.wishes || [];
    var have = {};
    var held = {};
    var hits = {};

    data.items.forEach(function (item) { if (item.wanted) have[item.c] = (have[item.c] || 0) + item.q; });
    data.basket.forEach(function (item) { if (!item.no) held[item.c] = true; });
    (wish.chips || []).forEach(function (chip) { hits[chip.name] = !!chip.hit; });

    return wishes.map(function (w) {
      return { key: w.c, name: w.n, trouble: w.trouble ? labels.trouble : '', hit: hits[w.n] || !!held[w.c], on: station.kind === String(w.c), isNone: !have[w.c], have: have[w.c] ? labels.youHave.replace('{0}', have[w.c]) : labels.youHaveNone };
    });
  }

  function drawMeter(node, label, value, note, part, tone) {
    var L = look();

    L.show(node, true);
    L.text(node.nbsLabel, label);
    L.text(node.nbsValue, value);
    L.text(node.nbsNote, note);
    L.bar(node.nbsBar, part);
    if (tone != null) L.cls(node.nbsBar, 'ex-bar' + (tone ? ' ' + tone : ''));
  }

  function drawNeeds(doc, node, state) {
    var L = look();
    var data = station.data;
    var labels = data.labels;
    var s = node.__slots;
    var wish = state.wish || {};
    var rows = wishRows(wish);
    var isPending = !rows.length && !!wish.show && !wish.noWish;

    L.text(s.wishtitle, labels.sheWants);
    L.show(s.wishtitle, rows.length || isPending);
    L.list(s.wishes, rows, function (row) { return row.key; }, makeWish(doc), updateWish);
    L.text(s.pending, labels.pending);
    L.show(s.pending, isPending);

    // While she is dying only food counts, and the game's screen works out how much of it is enough.
    var high = num(wish.satietyHigh);
    var isDying = !!wish.dying && !data.away && high > 0;
    var game = state.setup || {};

    if (isDying) {
      var satiety = num(wish.satiety);
      var tone = satiety >= high ? '' : satiety >= num(wish.satietyMin) ? 'warn' : 'bad';

      drawMeter(s.satiety, (game.localText && game.localText.basketSatietyLabel) || '', satiety + ' / ' + high, '', satiety / high, tone);
      L.text(s.satietyHint, game.satietyHintText);
      L.cls(s.satietyHint, 'ex-soft' + (tone ? ' ex-' + tone : ''));
    } else {
      L.show(s.satiety, false);
    }

    L.show(s.satietyHint, isDying);

    var cur = num(wish.cur);
    var max = num(wish.max);
    var gain = num(wish.gain);

    if (max > 0) {
      // The first bar is what the basket would bring it to, the second, on top of it, what it is now.
      drawMeter(s.progress, labels.progress, cur + ' / ' + max, gain > 0 ? labels.ifSent.replace('{0}', gain) : '', (cur + Math.max(0, gain)) / max, null);
      L.cls(s.progress.nbsNote, 'ex-good');
      s.progress.nbsBar.lastChild.style.transform = 'scaleX(' + Math.min(1, Math.max(0, cur / max)).toFixed(3) + ')';
    } else {
      L.show(s.progress, false);
    }

    if (state.maxKg > 0) {
      var free = state.maxKg - state.usedKg;

      drawMeter(s.weight, labels.weight, state.usedKg.toFixed(1) + ' / ' + state.maxKg.toFixed(1) + ' kg', labels.kgFree.replace('{0}', Math.max(0, free).toFixed(1)), state.usedKg / state.maxKg, free < 0 ? 'bad' : '');
    } else {
      L.show(s.weight, false);
    }

    L.text(s.plan, data.plan);
    L.show(s.plan, !!data.plan);
  }

  function drawButtons(node, state) {
    var L = look();
    var data = station.data;
    var labels = data.labels;
    var s = node.__slots;
    var isEmpty = !data.basket.length;
    var isOver = !!(state.setup && state.setup.basketOverflow);
    var breakable = data.basket.filter(function (it) { return it.br; }).length;

    function one(name, label, tip, isShown, isOff) {
      L.text(s[name], label);
      L.attr(s[name], 'data-tip', tip);
      L.show(s[name], isShown);
      L.off(s[name], isOff);
    }

    one('fill', labels.fill, labels.fillTitle, settings.fill && !data.away, false);
    one('takeall', labels.toBag, labels.toBagTitle, !data.away, isEmpty);
    one('putaway', labels.putAway, labels.putAwayTitle, settings.putAway && !data.away, isEmpty);
    one('breakdown', labels.breakDown + ' (' + breakable + ')', labels.breakDownTitle, breakable && !data.away, false);
    one('callback', labels.callBack, labels.callBackTitle, settings.callBack && data.away, false);
    one('send', data.away ? labels.away : labels.send, null, true, data.away || isEmpty || isOver);
    L.text(s.warn, isOver ? state.setup.basketHintText : '');
    L.show(s.warn, isOver);
  }

  function makeStat(doc) {
    return function () {
      var node = look().el(doc, 'div', 'ex-fig');

      node.nbsLabel = add(node, 'span');
      node.nbsValue = add(node, 'b');

      return node;
    };
  }

  function drawStatus(doc, node, state) {
    var L = look();
    var data = station.data;
    var labels = data.labels;
    var s = node.__slots;
    var tierName = state.wish && state.wish.tierName ? String(state.wish.tierName) : '';

    L.text(s.title, labels.title);
    L.text(s.day, data.day);
    L.text(s.game, labels.game);
    L.text(s.srctitle, labels.takeFrom);
    L.show(s.stats, (data.rows || []).length);
    L.list(s.stats, data.rows || [], function (row) { return row.label; }, makeStat(doc), function (stat, row) {
      var name = row.tier ? (tierName || row.tier) : '';

      L.text(stat.nbsLabel, row.label);
      L.text(stat.nbsValue, name && row.value ? clause(labels.clause, name, row.value) : (name || row.value));
      L.cls(stat.nbsValue, row.tone ? 'ex-' + row.tone : '');
    });
  }

  // The line along the bottom: what the button under the mouse does, else how to add items.
  function drawSay(node) {
    var labels = station.labels || {};

    look().text(node.__slots.say, station.tip || labels.addHint);
    look().cls(node.__slots.say, station.tip ? 'ex-say' : 'ex-gap');
  }

  // The station before its first answer: the frame and its titles, so opening the basket shows it at once.
  function drawEmpty(doc, node) {
    if (node.__drawn === 'empty') return;

    var L = look();
    var labels = station.labels || {};
    var s = node.__slots;

    node.__drawn = 'empty';
    ['places', 'list', 'grid', 'wishes', 'scope', 'stats'].forEach(function (name) { L.list(s[name], [], String, null, null); });
    ['day', 'bsub', 'say'].forEach(function (name) { L.text(s[name], ''); });
    ['stats', 'takehint', 'wishtitle', 'pending', 'satiety', 'satietyHint', 'progress', 'weight', 'plan', 'warn', 'fill', 'takeall', 'putaway', 'breakdown', 'callback', 'send'].forEach(function (name) { L.show(s[name], false); });
    L.text(s.title, labels.title || settings.appLabel);
    L.text(s.srctitle, labels.takeFrom);
    L.text(s.bname, labels.basket);
    L.text(s.game, labels.game || settings.gameLabel || 'Game screen');
  }

  // Redraws only when the data, the panel's numbers or the player's choices changed.
  function draw(doc, node) {
    if (!station.data) return;

    var state = station.state || {};
    var wish = state.wish || {};
    var isFilling = station.filling > Date.now();
    var isOver = !!(state.setup && state.setup.basketOverflow);
    var key = [station.version, station.sel, station.kind, station.filt, station.query, state.maxKg, state.usedKg, wish.cur, wish.max, wish.gain, wish.tierName, wish.show, wish.noWish,
      wish.dying, wish.satiety, wish.satietyMin, wish.satietyHigh, isOver, JSON.stringify(wish.chips || []), isFilling, infoTags().join(',')].join('|');

    if (key === node.__drawn) return;

    node.__drawn = key;
    drawPlaces(doc, node);
    drawItems(doc, node);
    drawGrid(doc, node, isFilling);
    drawNeeds(doc, node, state);
    drawButtons(node, state);
    drawStatus(doc, node, state);
    drawSay(node);
  }

  // The station lives in the page's body, outside the game's Vue app, so a re-render of the inventory leaves it alone.
  function stationNode(doc) {
    var node = doc.getElementById(STATION_ID);

    if (node && node.__slots) return node;
    if (node) node.parentNode.removeChild(node);

    node = doc.createElement('div');
    node.id = STATION_ID;
    node.className = 'unity-interactive';
    buildStation(node);
    // Clicks and keys stay in the station, so the inventory never reads them as its own.
    node.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    node.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopPropagation(); });
    node.addEventListener('click', function (e) { e.stopPropagation(); onClick(doc, node, e); });
    node.__input.addEventListener('input', function () {
      station.query = node.__input.value;
      draw(doc, node);
    });
    node.addEventListener('mousemove', function (e) { onHover(doc, node, e); });
    node.addEventListener('focusin', function () { syncTyping(doc); });
    node.addEventListener('focusout', function () { setTimeout(function () { syncTyping(doc); }, 0); });
    doc.body.appendChild(node);
    // The station fills the screen at any size, so the fit box is what has to fit. On a narrow screen it is drawn
    // smaller than 100%, like the game's screens are, so the take-from list keeps room for item names.
    etk.size(node, { mod: UI_SIZE_NAME, fit: node.__fit, fitWidth: true, onZoom: function () { forgetTip(node); } });

    var open = doc.getElementById(OPEN_ID);

    if (open) open.parentNode.removeChild(open);

    open = doc.createElement('button');
    open.id = OPEN_ID;
    open.className = 'unity-interactive';
    open.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    open.addEventListener('click', function (e) {
      e.stopPropagation();
      station.isOff = false;
      station.askAt = 0;
      node.__drawn = '';
    });
    doc.body.appendChild(open);

    return node;
  }

  // Keeps the rows where they were while items go in and out, so a click lands on the row that was under the mouse.
  // The order is set when the list is first shown and again when the place, tab or search changes; a stack that went
  // in whole keeps its row, greyed out at x0, and one new to the list joins at the bottom. A row belongs to a cell, not
  // an item id: taking one unit with Stacking sends the stack's own item into the basket and leaves the rest on the
  // same cell under a new id, and that rest has to stay on its row.
  function rowKey(item) {
    return item.owner + ':' + item.cfg + ':' + item.x + ',' + item.y;
  }

  function steady(items, key) {
    if (!station.order || station.orderKey !== key) {
      station.order = items.map(rowKey);
      station.orderSet = {};
      station.order.forEach(function (row) { station.orderSet[row] = true; });
      station.orderKey = key;
    }

    var byKey = {};

    items.forEach(function (item) {
      var row = rowKey(item);

      byKey[row] = item;
      station.seen[row] = item;

      if (!station.orderSet[row]) {
        station.orderSet[row] = true;
        station.order.push(row);
      }
    });

    return station.order.map(function (row) {
      if (byKey[row]) return byKey[row];

      var last = station.seen[row];

      return last ? { k: row, id: last.id, n: last.n, ic: last.ic, gone: true } : null;
    }).filter(function (item) { return item; });
  }

  function onClick(doc, node, e) {
    var target = e.target.closest('[data-p],[data-f],[data-w],[data-add],[data-take],[data-act]');
    var data = station.data;

    if (!target || !data) return;

    if (target.hasAttribute('data-p')) {
      station.sel = target.getAttribute('data-p');
      station.kind = '';
      draw(doc, node);
    } else if (target.hasAttribute('data-f')) {
      station.filt = target.getAttribute('data-f');
      draw(doc, node);
    } else if (target.hasAttribute('data-w')) {
      var kind = target.getAttribute('data-w');

      station.kind = station.kind === kind ? '' : kind;
      station.sel = 'all';
      station.filt = '';
      draw(doc, node);
    } else if (target.hasAttribute('data-add')) {
      var item = itemById(target.getAttribute('data-add'));

      if (!item) return;
      // The plugin says she can't take it, as a Toolkit toast; nothing moves.
      if (item.no) {
        send('add|' + item.id + '|one');

        return;
      }

      send('add|' + item.id + '|' + (e.shiftKey ? 'all' : 'one'));
      shownMoved(doc, node, item, e.shiftKey);
    } else if (target.hasAttribute('data-take')) {
      var taken = itemById(target.getAttribute('data-take'));

      send('take|' + target.getAttribute('data-take'));
      if (taken) shownMoved(doc, node, taken, true);
    } else {
      var act = target.getAttribute('data-act');

      if (act === 'game') {
        station.isOff = true;
        hideStation(doc);
      } else if (act === 'close') {
        closeBasket(doc);
      } else if (act === 'send') {
        sendBasket(doc);
      } else {
        // Shift+Fill packs the basket as full as it goes instead of to the goal, so only a plain Fill shows its picks
        // landing.
        var isMax = act === 'fill' && e.shiftKey;

        if (act === 'fill' && !isMax && !isBusy && (data.picks || []).length) {
          station.filling = Date.now() + FILL_SHOW_MS;
          station.isGuess = true;
        }

        press(isMax ? 'fillmax' : act);
        draw(doc, node);
      }
    }
  }

  // The game's inventory closes the way it does for a click beside its panel.
  function closeBasket(doc) {
    var state = basketState(doc);

    try {
      if (state.setup && typeof state.setup.onClose === 'function') state.setup.onClose();
      else doc.querySelector('.bg-mask').click();
    } catch (err) {
      send('diag|close failed: ' + err);
    }
  }

  // Send is the game's button press, so the game's checks and its sending all happen as usual.
  function sendBasket(doc) {
    var state = basketState(doc);

    // A new round scores differently, so the list sorts afresh.
    station.order = null;

    try {
      if (state.setup && typeof state.setup.onBasketSend === 'function') state.setup.onBasketSend();
      else doc.querySelector('.basket-send-btn').click();
    } catch (err) {
      send('diag|send failed: ' + err);
    }

    station.askAt = Date.now() + AFTER_MOVE_MS;
  }

  // Shows the click at once instead of waiting for the plugin's answer: one fewer in the stack, or the stack gone. The
  // plugin answers every move right after it runs, even when nothing changed, so a refused move comes back; until that
  // answer lands the station asks afresh.
  function shownMoved(doc, node, item, isWhole) {
    var data = station.data;

    if (isWhole || item.q <= 1) {
      data.items = data.items.filter(function (other) { return other !== item; });
      data.basket = data.basket.filter(function (other) { return other !== item; });
    } else {
      item.q -= 1;
    }

    station.isGuess = true;
    station.version++;
    draw(doc, node);
  }

  // The tip's text is built when the mouse reaches a new stack; moving within it only moves the tip.
  function onHover(doc, node, e) {
    var tip = node.__tip;
    var explained = e.target.closest('[data-tip]');
    var said = explained ? explained.getAttribute('data-tip') : '';

    if (said !== station.tip) {
      station.tip = said;
      drawSay(node);
    }

    var target = e.target.closest('[data-add],[data-take]');

    if (target !== station.hovered) {
      station.hovered = target;

      var item = target && itemById(target.getAttribute('data-add') || target.getAttribute('data-take'));

      if (!item || hasInfoTip(item)) {
        station.hovered = null;
        tip.style.display = 'none';

        return;
      }

      var kg = kgOf(item.kg, station.state);
      var gain = gainText(item);

      tip.textContent = '';
      add(tip, 'b', '', item.n);
      add(tip, 'div', 'ex-soft', placeName(item.owner));
      add(tip, 'div', 'ex-soft', item.w + 'x' + item.h + (kg ? '  ' + kg : '') + '  x' + item.q);
      if (gain) add(tip, 'div', 'ex-good', gain);

      tip.style.display = 'block';
      // Measured once per stack, on screen: reading the size after each move would make the browser lay the page out
      // again.
      var box = tip.getBoundingClientRect();

      tip.__w = box.width;
      tip.__h = box.height;
    }

    if (!target) return;

    // Worked out on screen, where the mouse is, then written in the station's px, which its UI size multiplies.
    var view = doc.defaultView;
    var zoom = zoomOf(node);
    var gap = 14 * zoom;
    var left = e.clientX + gap;
    var top = e.clientY + gap;

    if (left + tip.__w > view.innerWidth - 8) left = e.clientX - tip.__w - gap;
    if (top + tip.__h > view.innerHeight - 8) top = e.clientY - tip.__h - gap;

    tip.style.left = left / zoom + 'px';
    tip.style.top = top / zoom + 'px';
  }

  function show(el, display) {
    if (el && el.style.display !== display) el.style.display = display;
  }

  function hideStation(doc) {
    show(doc.getElementById(STATION_ID), 'none');
    show(doc.getElementById(OPEN_ID), 'none');
  }

  // Each time the basket opens, the station opens with it, on all storage, and asks afresh: nothing from the last
  // opening is kept but the labels.
  function openSession(doc) {
    station.isOpen = true;
    station.doc = doc;
    station.isOff = false;
    station.sel = 'all';
    station.kind = '';
    station.filt = '';
    station.query = '';
    station.data = null;
    station.byId = {};
    station.names = {};
    station.isGuess = false;
    station.order = null;
    station.seen = {};
    station.listKey = null;
    station.listShown = LIST_FIRST;
    station.tip = '';
    station.askAt = 0;
    station.filling = 0;
    station.hovered = null;
    station.waitSince = Date.now();
    station.version++;

    var node = stationNode(doc);

    node.__input.value = '';
    node.__tip.style.display = 'none';
  }

  function patchStation(doc, state) {
    var node = stationNode(doc);
    var open = doc.getElementById(OPEN_ID);
    var now = Date.now();

    station.state = state;

    if (station.isDead) {
      hideStation(doc);

      return;
    }

    if (station.isOff) {
      show(node, 'none');
      open.textContent = station.labels ? station.labels.station : settings.stationLabel || 'Basket station';
      show(open, 'block');

      return;
    }

    show(open, 'none');

    // Asks quickly until the first answer, then about once a second; afresh while it holds nothing or a guessed move.
    if (now >= station.askAt) {
      station.askAt = now + (station.data ? STATION_REFRESH_MS : FIRST_ASK_MS);
      send(station.data && !station.isGuess ? 'station' : 'station|new');
    }

    if (!station.data) {
      // An answer that does not come leaves the game's screen, still asking.
      if (now - station.waitSince > LOADING_MS) {
        show(node, 'none');

        return;
      }

      drawEmpty(doc, node);
      show(node, 'flex');

      return;
    }

    draw(doc, node);
    show(node, 'flex');
  }

  // The plugin's answer to 'station'; false turns the station off until the next start, leaving the game's screen.
  // Any answer ends a fill's landing view. One that arrives while the basket is closed is dropped: the next opening
  // asks afresh.
  function setStation(data) {
    if (data === false) {
      station.isDead = true;
      station.data = null;

      return;
    }

    if (!data || typeof data !== 'object' || !data.labels) return;

    station.filling = 0;
    station.labels = data.labels;

    if (!station.isOpen) return;

    var byId = {};
    var names = {};

    data.items.forEach(function (item) { byId[item.id] = item; });
    data.basket.forEach(function (item) { byId[item.id] = item; });
    data.places.forEach(function (place) { names[place.id] = place.name; });
    names[data.bag] = data.labels.bag;

    station.data = data;
    station.byId = byId;
    station.names = names;
    station.isGuess = false;
    station.hovered = null;
    station.version++;

    // Drawn now rather than on the next tick, so a move shows its answer at once.
    try {
      var doc = station.doc;
      var node = doc && doc.getElementById(STATION_ID);

      if (node && node.__slots && !station.isOff && !station.isDead) {
        draw(doc, node);
        show(node, 'flex');
      }
    } catch (e) {}
  }

  // Checked every 150 ms. The game hides a page by its frame's own style, which costs nothing to read, so a hidden page
  // never makes the browser work out the layout.
  function isFrameShown(frame) {
    if (frame.style.display === 'none') return false;
    if (frame.offsetWidth === 0 && frame.offsetHeight === 0) return false;

    var style = window.getComputedStyle(frame);

    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  // The address of the page in frame. The Toolkit (0.50.2 and newer) knows the inventory page when another mod has
  // renamed its file.
  function addressOf(frame) {
    return etk && etk.pageAddress ? etk.pageAddress(frame) : frame.src || '';
  }

  // The game can keep an old inventory page hidden next to a new one; only a shown page with the basket open counts,
  // and the station in any other is hidden.
  function patchBasket() {
    var frames = document.getElementsByTagName('iframe');
    var active = null;
    var activeState = null;

    for (var i = 0; i < frames.length; i++) {
      if (!/BackpackUI\.html/.test(addressOf(frames[i]))) continue;

      var doc = null;

      try {
        doc = frames[i].contentDocument;
      } catch (e) {}

      if (!doc) {
        if (!hasReportedAccess) send('diag|cannot reach the inventory page document (iframe ' + frames[i].src + ')');
        hasReportedAccess = true;
        continue;
      }

      if (!doc.head || !doc.body) continue;

      // The panel's state is a plain read; the layout is asked only of a page that has the basket open.
      var state = !active && frames[i].style.display !== 'none' ? basketState(doc) : null;

      if (state && state.isBasket && isFrameShown(frames[i])) {
        active = doc;
        activeState = state;
      } else {
        hideStation(doc);
      }
    }

    if (!active) {
      station.isOpen = false;
      station.doc = null;
      syncTyping(null);

      return;
    }

    look().dress(active);
    etk.addStyle(active, STATION_STYLE_ID, STATION_STYLE);

    if (!station.isOpen || station.doc !== active) openSession(active);

    patchStation(active, activeState);
    syncTyping(active);
  }


  // ===== UI size =====

  // The UI size the Toolkit draws the station at.
  function zoomOf(node) {
    var value = Number(node.style.zoom);

    return value > 0 ? value : 1;
  }

  // The fit box's height for a basket with this many rows.
  function fitHeight(rows) {
    return rows * PITCH - (PITCH - CELL) + BASKET_EXTRA;
  }

  // The basket pane's width for a basket with this many columns, before the room left caps it.
  function paneWidth(cols) {
    return Math.max(BASKET_WIDTH, cols * PITCH - (PITCH - CELL) + BASKET_PAD);
  }

  // A new size forgets the stack under the mouse, so the tip is measured again at that size.
  function forgetTip(node) {
    station.hovered = null;
    node.__tip.style.display = 'none';
  }


  // ===== The phone app =====

  var PHONE_CSS = [
    '.app.' + APP_CLASS + ' .app-icon{background:#a8712c}',
    '.' + SCREEN_CLASS + '{position:absolute;inset:0;z-index:50;display:flex;flex-direction:column;background:#17130f;color:#ece6da}',
    '.slnb-phone-bar{flex:none;display:flex;align-items:center;gap:10px;min-height:44px;padding:0 10px;border-bottom:1px solid #ffffff1c;background:#211b16;font-size:15px;font-weight:700}',
    '.slnb-phone-back{height:28px;padding:0 12px;border:0;border-radius:8px;background:#40372d;color:#ece6da;font-size:13px;cursor:pointer}',
    '.slnb-phone-title{flex:1}',
    '.slnb-phone-x{width:28px;height:28px;padding:0;border:0;border-radius:8px;background:transparent;color:#a9a196;font-size:20px;line-height:1;cursor:pointer}',
    '.slnb-phone-back:hover,.slnb-phone-x:hover{background:#51442f;color:#fff}',
    '.slnb-phone-body{flex:1;overflow-y:auto;padding:10px 12px;font-size:13px;line-height:1.4}',
    '.slnb-phone-body::-webkit-scrollbar{width:6px}',
    '.slnb-phone-body::-webkit-scrollbar-thumb{background:#5a4d3e;border-radius:3px}',
    '.slnb-rows{display:flex;flex-direction:column;gap:4px;margin-bottom:12px}',
    '.slnb-row{display:flex;justify-content:space-between;gap:10px;padding:6px 10px;border-radius:8px;background:#2c251e;color:#a9a196}',
    '.slnb-row-value{color:#ece6da;font-weight:600;text-align:right}',
    '.slnb-row-value.is-warn{color:#ffb02e}',
    '.slnb-row-value.is-bad{color:#ff8a78}',
    '.slnb-day{margin:12px 0 6px;font-weight:700}',
    '.slnb-entry{margin-bottom:4px;padding:6px 10px;border-left:3px solid #ffc933;border-radius:8px;background:#211b16}',
    '.slnb-entry.is-said{border-left-color:#8fb4dc;color:#cfdcec}',
    '.slnb-entry-head{color:#a9a196;font-size:12px}',
    '.slnb-entry-note{color:#74d162;font-size:12px}',
    '.slnb-empty{padding:16px 0;color:#a9a196;text-align:center}'
  ].join('\n');

  function make(doc, tag, className, text) {
    var node = doc.createElement(tag);

    if (className) node.className = className;
    if (text != null) node.textContent = text;

    return node;
  }

  function removeApps() {
    var frames = document.getElementsByTagName('iframe');

    for (var i = 0; i < frames.length; i++) {
      var doc = null;

      try {
        doc = frames[i].contentDocument;
      } catch (e) {}

      if (!doc || !/PhoneSMS\.html/.test(frames[i].src || '')) continue;

      var tiles = doc.querySelectorAll('.' + APP_CLASS);

      for (var j = 0; j < tiles.length; j++) tiles[j].remove();
    }
  }

  // The markup of the other phone apps: an icon square with a stroked glyph, and the label under it.
  function phoneApp(doc) {
    var app = make(doc, 'div', 'app ' + APP_CLASS);

    // Exiled's Toolkit puts marked apps in the phone's dock, lowest number first; without it this does nothing.
    app.setAttribute('data-etk-phone', '20');
    var icon = make(doc, 'div', 'app-icon');
    var glyph = make(doc, 'div', 'icon-glyph');
    var svg = doc.createElementNS(SVG_NS, 'svg');

    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    BASKET_STROKES.forEach(function (d) {
      var stroke = doc.createElementNS(SVG_NS, 'path');

      stroke.setAttribute('d', d);
      stroke.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(stroke);
    });
    glyph.appendChild(svg);
    icon.appendChild(glyph);
    app.appendChild(icon);
    app.appendChild(make(doc, 'div', 'app-label', settings.appLabel));
    app.addEventListener('click', function (e) {
      e.stopPropagation();
      openPhone(doc);
    });

    return app;
  }

  // The app this page was given, while it is still on the page. Exiled's Toolkit moves it into the phone's dock, which
  // keeps it on the page.
  function hasApp(doc) {
    var app = doc.slnbApp;

    return !!app && app.isConnected === true;
  }

  // The game and other mods change the phone page constantly while it is open, so once the app is in, each change
  // costs one check that it is still on the page, and no search.
  function addApp(doc) {
    if (!settings.app || hasApp(doc)) return;

    // Look for an app anywhere on the page, not only in the grid, in case one went in before this page was known.
    var found = doc.querySelector('.' + APP_CLASS);

    if (found) {
      doc.slnbApp = found;
      return;
    }

    var grid = doc.querySelector('.app-grid');

    if (!grid) return;

    etk.addStyle(doc, PHONE_STYLE_ID, PHONE_CSS);
    doc.slnbApp = grid.appendChild(phoneApp(doc));
  }

  function addAppSafely(doc) {
    try {
      addApp(doc);
    } catch (e) {}
  }

  // The game builds a new phone page every time the phone opens and shows it two frames after the page starts, long
  // before the next page check. So a phone page is watched from the moment its frame appears, and the app goes in
  // while the game builds the page. The observer runs before the next paint; addApp only adds what is missing.
  function watchPhonePage(frame) {
    try {
      var doc = frame.contentDocument;
      var win = doc && doc.defaultView;

      if (!doc || !win || !PHONE_PAGE.test(String(win.location.href))) return false;

      if (!doc.slnbPhoneWatched && typeof win.MutationObserver !== 'undefined') {
        doc.slnbPhoneWatched = true;
        new win.MutationObserver(function () { addAppSafely(doc); }).observe(doc, { childList: true, subtree: true });
      }

      addAppSafely(doc);

      return true;
    } catch (e) {
      // A page from another origin, or one being torn down: the page check tries again.
      return true;
    }
  }

  // A new frame first holds an empty document; the phone page replaces it a moment later. Look each frame until it is
  // there, for about two seconds at most. A new look at a frame ends the one before it, so a frame has one chase.
  function chasePhonePage(frame) {
    var chase = frame.slnbPhoneChase = (frame.slnbPhoneChase || 0) + 1;
    var framesLeft = CHASE_FRAMES;

    function step() {
      if (frame.slnbPhoneChase !== chase || watchPhonePage(frame) || --framesLeft <= 0 || typeof requestAnimationFrame === 'undefined') return;

      requestAnimationFrame(step);
    }

    step();
  }

  function onFrame(frame) {
    if (!PHONE_PAGE.test(String(frame.src || ''))) return;

    if (!frame.slnbPhoneFrame) {
      frame.slnbPhoneFrame = true;
      frame.addEventListener('load', function () { chasePhonePage(frame); });
    }

    chasePhonePage(frame);
  }

  // Every game page is an iframe in this document: a new one, or one sent to a new address, is looked at at once.
  function watchFrames() {
    if (typeof MutationObserver === 'undefined') return;

    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var record = records[i];

        if (record.type === 'attributes') {
          if (record.target.tagName === 'IFRAME') onFrame(record.target);

          continue;
        }

        for (var j = 0; j < record.addedNodes.length; j++) {
          var node = record.addedNodes[j];

          if (node.nodeType !== 1) continue;

          if (node.tagName === 'IFRAME') {
            onFrame(node);
            continue;
          }

          var inner = node.getElementsByTagName('iframe');

          for (var k = 0; k < inner.length; k++) onFrame(inner[k]);
        }
      }
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  }

  function patchPhone(doc, frame) {
    addApp(doc);

    if (phone.screen && phone.screen.ownerDocument === doc) {
      if (frame.style.display === 'none' || !phone.screen.isConnected) closePhone();
      else if (Date.now() >= phone.refreshAt) askForData();
    }
  }

  function openPhone(doc) {
    var panel = doc.querySelector('.sms-panel');

    if (!panel) return;

    closePhone();

    var screen = make(doc, 'div', SCREEN_CLASS);
    var bar = make(doc, 'div', 'slnb-phone-bar');
    var back = make(doc, 'button', 'slnb-phone-back', (phone.data && phone.data.back) || 'Back');
    var title = make(doc, 'span', 'slnb-phone-title', settings.appLabel);
    var close = make(doc, 'button', 'slnb-phone-x', '\u00d7');

    back.addEventListener('click', function (e) { e.stopPropagation(); closePhone(); });
    close.addEventListener('click', function (e) { e.stopPropagation(); closePhone(); });
    bar.appendChild(back);
    bar.appendChild(title);
    bar.appendChild(close);
    screen.appendChild(bar);
    screen.appendChild(make(doc, 'div', 'slnb-phone-body'));
    screen.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    panel.appendChild(screen);
    phone.screen = screen;

    if (phone.data) render();

    askForData();
  }

  function closePhone() {
    if (phone.screen) phone.screen.remove();

    phone.screen = null;
  }

  // The plugin answers only when something changed since its last answer, so a page that holds nothing asks afresh.
  function askForData() {
    phone.refreshAt = Date.now() + APP_REFRESH_MS;
    send(phone.data ? 'app' : 'app|new');
  }

  // The plugin's answer to 'app': her status rows and the log, grouped by day, newest first.
  function app(data) {
    phone.data = data;

    if (phone.screen) render();
  }

  // The status rows and the newest entries go in at once; the rest of the log follows a few dozen a frame, so opening
  // the phone on a long log never holds a frame up. A newer render, or the phone closing, ends the one before it.
  function render() {
    var screen = phone.screen;
    var doc = screen.ownerDocument;
    var body = screen.__slnbBody || (screen.__slnbBody = screen.querySelector('.slnb-phone-body'));
    var data = phone.data;

    if (!body || !data || screen.__slnbData === data) return;

    screen.__slnbData = data;

    var scroll = body.scrollTop;
    var token = phone.renderToken = (phone.renderToken || 0) + 1;

    screen.querySelector('.slnb-phone-title').textContent = data.title;
    screen.querySelector('.slnb-phone-back').textContent = data.back;
    body.textContent = '';

    var rows = make(doc, 'div', 'slnb-rows');

    (data.rows || []).forEach(function (row) {
      var line = make(doc, 'div', 'slnb-row');

      var value = row.tier && row.value ? clause(data.clause, row.tier, row.value) : (row.tier || row.value);

      line.appendChild(make(doc, 'span', 'slnb-row-label', row.label));
      line.appendChild(make(doc, 'span', 'slnb-row-value' + (row.tone ? ' is-' + row.tone : ''), value));
      rows.appendChild(line);
    });
    body.appendChild(rows);

    if (!data.days || !data.days.length) body.appendChild(make(doc, 'div', 'slnb-empty', data.empty));

    var days = data.days || [];
    var at = { day: 0, entry: -1 };

    // Builds up to count more lines (a day's heading or an entry) off the page, then puts them in with one change.
    function more(count) {
      var chunk = make(doc, 'div', 'slnb-chunk');

      for (var n = 0; n < count && at.day < days.length; n++) {
        var day = days[at.day];

        if (at.entry < 0) {
          chunk.appendChild(make(doc, 'div', 'slnb-day', day.label));
        } else {
          var entry = day.entries[at.entry];
          var node = make(doc, 'div', 'slnb-entry is-' + entry.kind);

          node.appendChild(make(doc, 'div', 'slnb-entry-head', entry.time + '  ' + entry.label));
          node.appendChild(make(doc, 'div', 'slnb-entry-text', entry.text));

          if (entry.note) node.appendChild(make(doc, 'div', 'slnb-entry-note', entry.note));

          chunk.appendChild(node);
        }

        if (++at.entry >= (day.entries || []).length) {
          at.day++;
          at.entry = -1;
        }
      }

      body.appendChild(chunk);

      // The place the list was read to is kept as soon as the list is long enough to reach it again.
      if (body.scrollTop < scroll) body.scrollTop = scroll;
    }

    function step() {
      if (phone.renderToken !== token || phone.screen !== screen) return;

      more(PHONE_CHUNK);

      if (at.day < days.length && typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(step);
    }

    more(PHONE_FIRST);

    if (at.day < days.length) {
      if (typeof requestAnimationFrame === 'undefined') more(Infinity);
      else requestAnimationFrame(step);
    }
  }

  function patchPhones() {
    var frames = document.getElementsByTagName('iframe');
    var isOpenSomewhere = false;

    for (var i = 0; i < frames.length; i++) {
      if (!/PhoneSMS\.html/.test(frames[i].src || '')) continue;

      var doc = null;

      try {
        doc = frames[i].contentDocument;
      } catch (e) {}

      if (!doc || !doc.body) continue;

      patchPhone(doc, frames[i]);

      if (phone.screen && phone.screen.ownerDocument === doc) isOpenSomewhere = true;
    }

    if (phone.screen && !isOpenSomewhere) closePhone();
  }

  // The HUD page (CoreUI1) gets two lines from the plugin, sent when they change. The alert line goes on the game's
  // Rescue panel: the most urgent warning, "+N more", and every warning in a list that opens on hover. The basket line
  // says what the basket holds while it is home and not empty, with or without an aid event: on the Rescue panel while
  // there is one, otherwise in a small panel in the top left, under the event list. The panels ignore the
  // mouse, so the lines take it back and carry data-interactive, which is how the HUD tells the game a pointer over it
  // is on the UI.
  var HUD_ID = 'slnb-hud-alert';
  var HUD_BASKET_ID = 'slnb-hud-basket';
  var HUD_PANEL_ID = 'slnb-hud-basket-panel';
  var HUD_STYLE_ID = 'slnb-hud-style';
  var HUD_STYLE = [
    '.slnb-hud-line{position:relative;pointer-events:auto;display:flex;align-items:center;gap:6px;min-width:0;font-size:12px;font-weight:700;text-shadow:0 1px 1px #000;white-space:nowrap;cursor:default}',
    '.slnb-hud-line.is-warn{color:#ffb02e}',
    '.slnb-hud-line.is-bad{color:#ff8a78}',
    '.slnb-hud-line.is-basket{color:#ece6da}',
    '.slnb-hud-dot{flex:none;width:8px;height:8px;border-radius:4px;background:currentColor}',
    '.slnb-hud-text{overflow:hidden;text-overflow:ellipsis}',
    '.slnb-hud-more{flex:none;color:#d8d0c2;font-weight:400}',
    '.slnb-hud-tip{position:absolute;left:0;top:100%;z-index:30;display:none;box-sizing:border-box;width:300px;margin-top:6px;padding:8px 10px;border:1px solid #ffffff1c;border-radius:8px;background:#211b16;color:#ece6da;font-weight:400;text-shadow:none;white-space:normal;line-height:1.4;pointer-events:none}',
    '.slnb-hud-line:hover .slnb-hud-tip{display:block}',
    '.slnb-hud-tip b{display:block;font-size:13px}',
    '.slnb-hud-tip div{margin-top:4px;padding-left:8px;border-left:3px solid #ffb02e}',
    '.slnb-hud-tip div.is-bad{border-left-color:#ff6b57}',
    '.slnb-hud-line.is-basket .slnb-hud-tip div{border-left-color:#5a5650}',
    '#' + HUD_PANEL_ID + '{box-sizing:border-box;width:320px;margin-top:6px;padding:7px 12px;border-radius:8px;background:#17130fcc;pointer-events:none}'
  ].join('\n');
  var HUD_PAGE = /CoreUI1\.html/;
  var hud = { data: null, alertKey: '', basketKey: '' };
  // The Toolkit's check of the HUD page, which hands that page to patchHudIn at every check.
  var hudWatch = null;

  function setHud(data) {
    hud.data = data || null;
    // Kept with the data, so the page check compares them without building them again.
    hud.alertKey = hud.data && hud.data.text ? JSON.stringify([hud.data.text, hud.data.tone, hud.data.more, hud.data.title, hud.data.all]) : '';
    hud.basketKey = hud.data && hud.data.basket ? JSON.stringify(hud.data.basket) : '';

    // Drawn now rather than at the next check.
    if (hudWatch) hudWatch.refresh();
  }

  function drawAlert(doc, line) {
    var data = hud.data;

    line.className = 'slnb-hud-line ' + (data.tone === 'bad' ? 'is-bad' : 'is-warn');
    line.textContent = '';
    line.appendChild(make(doc, 'span', 'slnb-hud-dot'));
    line.appendChild(make(doc, 'span', 'slnb-hud-text', data.text));

    if (data.more) line.appendChild(make(doc, 'span', 'slnb-hud-more', data.more));

    var tip = make(doc, 'span', 'slnb-hud-tip');

    tip.appendChild(make(doc, 'b', null, data.title));
    (data.all || []).forEach(function (alert) {
      tip.appendChild(make(doc, 'div', alert.tone === 'bad' ? 'is-bad' : '', alert.text));
    });
    line.appendChild(tip);
  }

  function drawBasketLine(doc, line) {
    var basket = hud.data.basket;

    line.className = 'slnb-hud-line is-basket';
    line.textContent = '';
    line.appendChild(make(doc, 'span', 'slnb-hud-text', basket.text));

    var tip = make(doc, 'span', 'slnb-hud-tip');

    tip.appendChild(make(doc, 'b', null, basket.title));
    (basket.items || []).forEach(function (item) {
      tip.appendChild(make(doc, 'div', null, item));
    });
    line.appendChild(tip);
  }

  function dropHud(lines, name) {
    var node = lines[name];

    if (node && node.parentNode) node.parentNode.removeChild(node);

    lines[name] = null;
  }

  // Puts a line (made once per page) into host, before the given node when there is one, and draws it again only when
  // its data changed.
  function placeHud(doc, lines, name, id, host, before, draw, key) {
    var line = lines[name];

    if (!line) {
      line = lines[name] = doc.createElement('div');
      line.id = id;
      line.setAttribute('data-interactive', '');
      line.__slnbDrawn = '';
    }

    if (line.parentNode !== host) host.insertBefore(line, before && before.parentNode === host ? before : null);

    if (line.__slnbDrawn !== key) {
      draw(doc, line);
      line.__slnbDrawn = key;
    }
  }

  // The neighbor's Rescue panel is the one with her wish chips; the warehouse rescue uses the same class without them.
  // The page's live list of wish rows says whether there is one without a search, and the panel found for a wish row is
  // kept while that row is on the page.
  function rescuePanelIn(doc, lists) {
    var found = doc.__slnbRescue;

    if (found && found.wish.isConnected) return found.panel;

    var wish = lists.wish.length ? lists.wish[0] : null;
    var panel = wish && wish.closest('.rescue-panel');

    doc.__slnbRescue = panel ? { wish: wish, panel: panel } : null;

    return panel;
  }

  // The basket's panel while there is no Rescue panel: in the top-left panel, right after the event list when it
  // shows, so it sits where the Rescue panel would.
  function basketPanelIn(doc, lines, top, events) {
    var panel = lines.panel;

    if (!panel) {
      panel = lines.panel = doc.createElement('div');
      panel.id = HUD_PANEL_ID;
    }

    if (events && events.parentNode === top) {
      if (events.nextElementSibling !== panel) top.insertBefore(panel, events.nextSibling);
    } else if (panel.parentNode !== top) {
      top.appendChild(panel);
    }

    return panel;
  }

  function patchHudIn(doc) {
    var lines = doc.__slnbHud || (doc.__slnbHud = { alert: null, basket: null, panel: null });
    var hasAlert = !!hud.alertKey;
    var hasBasket = !!hud.basketKey;

    if (!hasAlert && !hasBasket) {
      dropHud(lines, 'alert');
      dropHud(lines, 'basket');
      dropHud(lines, 'panel');

      return;
    }

    // Live lists, made once per page, so finding the panels each check costs no search.
    var lists = doc.__slnbLists || (doc.__slnbLists = {
      wish: doc.getElementsByClassName('rescue-wishrow'),
      top: doc.getElementsByClassName('top-left-panel'),
      events: doc.getElementsByClassName('event-panel')
    });
    var rescue = rescuePanelIn(doc, lists);
    var top = lists.top.length ? lists.top[0] : null;

    if (!rescue && !(hasBasket && top)) {
      dropHud(lines, 'alert');
      dropHud(lines, 'basket');
      dropHud(lines, 'panel');

      return;
    }

    etk.addStyle(doc, HUD_STYLE_ID, HUD_STYLE);

    if (hasAlert && rescue) placeHud(doc, lines, 'alert', HUD_ID, rescue, lines.basket, drawAlert, hud.alertKey);
    else dropHud(lines, 'alert');

    if (!hasBasket) {
      dropHud(lines, 'basket');
      dropHud(lines, 'panel');

      return;
    }

    placeHud(doc, lines, 'basket', HUD_BASKET_ID, rescue || basketPanelIn(doc, lines, top, lists.events.length ? lists.events[0] : null), null, drawBasketLine, hud.basketKey);

    if (rescue) dropHud(lines, 'panel');
  }

  // Runs once the Toolkit's page API is there: at once when its script ran first, else when it runs. The HUD lines
  // go through the Toolkit's page check. The station keeps a check of its own: it picks the one shown inventory page
  // with the basket open out of every inventory page and hides the station in the rest, more often than the Toolkit
  // checks, so it opens and closes with the basket. So does the phone: it closes the open app when no phone page holds
  // it any more, and its frames are watched from the moment they appear, so the app is in before the page first shows.
  function startWithToolkit(api) {
    etk = api;
    hudWatch = etk.watchPages(HUD_PAGE, patchHudIn, { everyCheck: true });
    watchFrames();

    setInterval(function () {
      try {
        patchBasket();
      } catch (e) {}
    }, 150);

    setInterval(function () {
      try {
        patchPhones();
      } catch (e) {}
    }, 400);

    send('ready');
  }

  window.__slneighborbasket = { status: status, setup: setup, app: app, station: setStation, hud: setHud };
  (window.ExiledToolkitReady = window.ExiledToolkitReady || []).push(startWithToolkit);
})();
