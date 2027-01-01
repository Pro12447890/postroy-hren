import './ui.css';
import type { EnvironmentState } from '../world/World';
import type { PlayerInput } from '../world/Player';
import { MODE_LABEL, WEAPONS, type FireMode, type WeaponId, type WeaponInfo } from '../game/weapons';
import { workshopMarkup } from './WorkshopPanel';

export type Panel = 'workshop' | 'settings' | 'help' | 'inventory' | 'pause';

export type UIHooks = {
  onStart: (weapon: WeaponId) => void;
  onSlot: (index: number) => void;
  onPanel: (panel: Panel | null) => void;
  onSettings: () => void;
  onRespawn: () => void;
};

const WEAPON_CARDS: Array<{ id: WeaponId; number: string; type: string; bullets: string[]; visual: string }> = [
  { id: 'dm72', number: '01', type: 'АВТОМАТ', bullets: ['3 режима огня', 'Короткий магазин', 'Здоровая ручка'], visual: 'dm' },
  { id: 'rtx', number: '02', type: 'ВИДЕОКАРТА', bullets: ['Яйца с физикой', 'Реальный перегрев', 'Красивейший вентилятор'], visual: 'rtx' },
  { id: 'potatnik', number: '03', type: 'АРГУМЕНТ', bullets: ['3 картошки за 0,5 сек', 'Угольная геометрия', 'Без объяснений'], visual: 'potato' },
];

const SLOT_CONTENT = [
  { title: 'DM-72(12)', icon: '↗', hint: 'автомат', weapon: 'dm72' },
  { title: 'RTX 7077', icon: '◉', hint: 'яйца', weapon: 'rtx' },
  { title: 'Поблатник', icon: '✳', hint: 'картошка', weapon: 'potatnik' },
  { title: 'Брусок', icon: '▰', hint: 'добавить блок', weapon: '' },
  { title: 'Ключ', icon: '⌁', hint: 'мастерская', weapon: '' },
  { title: 'Ящик', icon: '▤', hint: 'боезапас', weapon: '' },
  { title: 'Чертёж', icon: '◇', hint: 'скачать JSON', weapon: '' },
];

export class GameInterface {
  private readonly root: HTMLElement;
  private readonly hooks: UIHooks;
  private readonly slots: HTMLElement[] = [];
  private readonly weaponName: HTMLElement;
  private readonly weaponMode: HTMLElement;
  private readonly ammoValue: HTMLElement;
  private readonly heatBar: HTMLElement;
  private readonly clockText: HTMLElement;
  private readonly weatherText: HTMLElement;
  private readonly fpsText: HTMLElement;
  private readonly speedText: HTMLElement;
  private readonly lockBadge: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly nightShade: HTMLElement;
  private readonly startScreen: HTMLElement;
  private readonly panels: Record<Panel, HTMLElement>;
  private currentPanel: Panel | null = null;
  private gameStarted = false;
  private _sensitivity = 1;
  private _volume = 0.58;
  private _quality = 'balanced';

  constructor(root: HTMLElement, hooks: UIHooks) {
    this.root = root;
    this.hooks = hooks;
    this.root.innerHTML = this.renderMarkup();
    this.weaponName = this.require('.hud-weapon-name');
    this.weaponMode = this.require('.hud-mode');
    this.ammoValue = this.require('.hud-ammo');
    this.heatBar = this.require('.heat-fill');
    this.clockText = this.require('.clock-time');
    this.weatherText = this.require('.clock-weather');
    this.fpsText = this.require('.fps-value');
    this.speedText = this.require('.speed-value');
    this.lockBadge = this.require('.pointer-badge');
    this.prompt = this.require('.interact-prompt');
    this.nightShade = this.require('.night-vignette');
    this.startScreen = this.require('.start-screen');
    this.panels = {
      pause: this.require('.pause-overlay'), workshop: this.require('.workshop-scrim'),
      settings: this.require('.settings-scrim'), help: this.require('.help-scrim'),
      inventory: this.require('.inventory-full'),
    };
    for (const panel of Object.values(this.panels)) panel.inert = true;
    this.startScreen.inert = false;
    this.require('.topbar').inert = this.require('.bottom-hud').inert = true;
    this.root.querySelectorAll<HTMLElement>('.inventory-slot').forEach((slot) => this.slots.push(slot));
    this.bindEvents();
    this.restoreSettings();
    this.setWeapon({ ...WEAPONS.dm72, ammo: 60, heat: 0 }, 'single');
  }

  private require(selector: string) {
    const item = this.root.querySelector<HTMLElement>(selector);
    if (!item) throw new Error(`Missing UI component ${selector}`);
    return item;
  }

  private renderMarkup() {
    const cards = WEAPON_CARDS.map((card) => `
      <button class="weapon-card ${card.visual}" data-weapon="${card.id}" type="button">
        <span class="weapon-card-top"><span>${card.number} / ${card.type}</span><span class="card-radio"></span></span>
        <span class="weapon-art weapon-art-${card.visual}" aria-hidden="true">
          <i></i><b></b><em></em><small></small><strong></strong>
        </span>
        <span class="weapon-card-title">${WEAPONS[card.id].name}</span>
        <span class="weapon-card-copy">${WEAPONS[card.id].tagline}</span>
        <span class="weapon-card-features">${card.bullets.map((item) => `<span><i></i>${item}</span>`).join('')}</span>
        <span class="choose-weapon">ВЗЯТЬ И ПОЙТИ <b>↗</b></span>
      </button>`).join('');
    const slots = SLOT_CONTENT.map((slot, i) => `
      <button class="inventory-slot ${i === 0 ? 'active' : ''}" data-slot="${i}" ${slot.weapon ? `data-weapon="${slot.weapon}"` : ''} type="button" aria-label="Слот ${i + 1}: ${slot.title}">
        <span class="slot-num">${i + 1}</span><span class="slot-icon">${slot.icon}</span><span class="slot-name">${slot.title}</span><span class="slot-hint">${slot.hint}</span>
      </button>`).join('');
    const invItems = SLOT_CONTENT.map((slot, i) => `<button class="inv-row" data-slot="${i}"><span class="inv-row-num">${String(i + 1).padStart(2, '0')}</span><span>${slot.title}</span><small>${slot.hint}</small></button>`).join('');
    return `
      <div class="night-vignette"></div>
      <div class="world-grain"></div>
      <div class="hud-shell">
        <header class="topbar">
          <div class="brand-mark"><span class="brand-spark">✳</span><span><b>ПХ</b><small>СЕРНОРУСЬ · 01</small></span></div>
          <div class="top-location"><span class="location-dot"></span><span><b>АЭРОЗАВОД «ЗАНУДОВО»</b><small>ПУЛКИНСКИЙ ЛЕС · ОБЛАСТЬ НИЗИНА</small></span></div>
          <div class="top-actions">
            <div class="time-chip"><span class="sun-icon">◐</span><span class="clock-time">07:30</span><i></i><span class="clock-weather">погода в порядке</span></div>
            <button class="icon-button" data-action="help" type="button" title="Помощь / F1">?</button>
            <button class="icon-button settings-button" data-action="settings-open" type="button" title="Настройки"><span>☷</span></button>
          </div>
        </header>

        <section class="mission-card"><div class="mission-line"><span class="eyebrow">АНГАР 04 · СБОРКА</span><span class="mission-check">✳</span></div><h2>Никто не знает,<br>что мы <em>строим.</em></h2><p><kbd>B</kbd> Открыть мастерскую</p><div class="mission-progress"><span></span></div><div class="mission-meta"><span>ДЕТАЛЕЙ НА ПЛОЩАДКЕ</span><b></b></div></section>

        <section class="world-note"><span class="world-note-symbol">↳</span><span><b>Карта тут своя</b><small>апрон ∙ поля ∙ лес ∙ где-то водоём</small></span></section>

        <div class="crosshair"><i></i><b></b><i></i><small></small></div>
        <div class="interact-prompt"><kbd>E</kbd><span>ВОЙТИ В МАСТЕРСКУЮ</span></div>
        <div class="pointer-badge"><span></span> КЛИК — ЗАХВАТ МЫШИ · СРЕДНЯЯ КНОПКА — ОБЗОР</div>
        <div class="crouch-indicator" hidden>↘ КРАДУСЬ</div>
        <div class="view-mode" hidden aria-live="polite">◉ ОТ ТРЕТЬЕГО ЛИЦА</div>

        <aside class="left-bottom"><div class="mini-map-wrap"><div class="mini-map"><img src="${import.meta.env.BASE_URL}assets/map.jpg" alt=""/><span class="map-player"></span><span class="map-viewport"></span></div><div class="map-north">N</div><div class="map-scale">СХЕМА 1:4096</div></div><div class="movement-hint"><b>КАК ХОДИТЬ</b><div><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd><span>прогулка</span></div><div><kbd>SPACE</kbd><span>прыгнуть</span></div><div><kbd>SHIFT</kbd><span>красться</span></div><div><kbd>V</kbd><span>вид от третьего лица</span></div></div></aside>

        <aside class="right-bottom"><div class="status-tile"><span class="status-icon">⌖</span><div><small>СКОРОСТЬ</small><b><span class="speed-value">0.0</span> <i>м/с</i></b></div></div><div class="status-tile"><span class="status-icon status-heat-icon">◉</span><div><small>ТЕМПЕРАТУРА</small><b class="temp-value">Нормально</b><div class="heat-track"><i class="heat-fill"></i></div></div></div><div class="fps-tag"><span class="fps-pip"></span><span class="fps-value">60</span> FPS</div></aside>

        <section class="bottom-hud">
          <div class="hud-weapon"><div class="hud-weapon-icon">↗</div><div class="hud-weapon-text"><small>В РУКАХ</small><b class="hud-weapon-name">Деймиксашников DM-72(12)</b><span class="hud-mode">ОДИНОЧНЫЙ</span></div><div class="hud-ammo-block"><b class="hud-ammo">60</b><small>ПАТРОНОВ</small></div><div class="hud-ammo-glyph">▮▮▮</div></div>
          <div class="inventory-bar">${slots}</div>
          <div class="hud-controls"><span><kbd>LMB</kbd> стрелять</span><span><kbd>RMB</kbd> прицел</span><span><kbd>R</kbd> режим</span><span><kbd>TAB</kbd> рюкзак</span><span><kbd>B</kbd> мастерская</span></div>
        </section>

        <div class="pause-overlay"><div class="pause-box"><span class="eyebrow">СЕКУНДОЧКУ</span><h2>МИР НЕ СТАВИТСЯ<br><em>НА ПАУЗУ.</em></h2><p>Но хотя бы мышку можно вернуть себе.</p><button class="button-primary resume-button" data-action="resume">Продолжить ↗</button><button class="button-quiet" data-action="workshop-open">Мастерская</button><button class="button-quiet" data-action="settings-open">Настройки</button><button class="button-quiet" data-action="help">Помощь</button><button class="button-quiet" data-action="respawn">В аэропорт</button></div></div>

        <section class="start-screen" style="--start-map: url('${import.meta.env.BASE_URL}assets/map.jpg')" aria-modal="true" role="dialog" aria-labelledby="start-title">
          <div class="intro-orbit orbit-one"></div><div class="intro-orbit orbit-two"></div><div class="intro-top"><span class="intro-stamp">НЕОФИЦИАЛЬНЫЙ СИМУЛЯТОР<br>НЕОБЯЗАТЕЛЬНОЙ СЛОЖНОСТИ</span><span class="intro-version">BETA / 0.9.0<br>СЕРНОРУСЬ</span></div>
          <div class="intro-title-wrap"><div class="intro-overline"><span>ИГРА ПРО ТО, КАК</span><span>ВСЁ ПОШЛО НЕ ПО ПЛАНУ</span></div><h1 id="start-title"><span>ПОСТРОЙ</span><strong>ХРЕНЬ</strong><i>™</i></h1><div class="intro-subtitle"><span>3D-ПЕСОЧНИЦА</span><b>·</b><span>АЭРОПОРТ</span><b>·</b><span>ОСМЫСЛЕННОСТЬ НЕ ОБЯЗАТЕЛЬНА</span></div></div>
          <div class="intro-divider"><span>ПЕРЕД ТЕМ КАК ИДТИ</span><i></i><span>ВЫБЕРИ, ЧЕМ БУДЕШЬ ОБЪЯСНЯТЬ ПРОИСХОДЯЩЕЕ</span></div>
          <div class="weapon-pick-grid">${cards}</div>
          <div class="intro-footer"><span><kbd>WASD</kbd> движение&nbsp; / &nbsp;<kbd>МЫШЬ</kbd> смотреть&nbsp; / &nbsp;<kbd>SHIFT</kbd> красться</span><span>НАСТОЯЩИЕ ОБЛАКА. НЕ НАСТОЯЩИЕ РЕШЕНИЯ.</span></div>
          <div class="intro-scribble">* симуляция не гарантирует ни полёт, ни картошку</div>
        </section>

        ${workshopMarkup()}

        <section class="modal-scrim settings-scrim"><div class="settings-panel glass-panel"><header class="panel-header"><div><span class="eyebrow">СЛУХИ О ПЕРФЕКЦИОНИЗМЕ</span><h2>НАСТРОЙКИ.</h2><p>Без танцев с бубном. Почти.</p></div><button class="close-button" data-action="settings-close" type="button">×</button></header><div class="settings-list">
          <label class="setting-row"><span><b>ЧУВСТВИТЕЛЬНОСТЬ</b><small>Как быстро хочется вертеться</small></span><input data-setting="sensitivity" type="range" min="0.3" max="2.2" step="0.05" value="1"><output class="sensitivity-value">1.00×</output></label>
          <label class="setting-row"><span><b>ГРОМКОСТЬ СТРЕЛЬБЫ</b><small>Генерируется в браузере</small></span><input data-setting="volume" type="range" min="0" max="1" step="0.01" value="0.58"><output class="volume-value">58%</output></label>
          <div class="setting-row"><span><b>КАЧЕСТВО КАРТИНКИ</b><small>Помни: это всё ещё браузер</small></span><div class="quality-options"><button data-quality="balanced" type="button">РАЗУМНО</button><button class="selected" data-quality="high" type="button">КРАСИВО</button><button data-quality="ultra" type="button">А ПОТЯНЕТ?</button></div></div>
          <div class="setting-row"><span><b>ЦИКЛ ДНЯ</b><small>Утро, вечер, опять утро</small></span><strong class="setting-static">15 МИНУТ · НЕ МЕНЯЕТСЯ</strong></div>
        </div><button class="button-primary settings-done" data-action="settings-close" type="button">НУ ВОТ, ХОРОШО <b>↗</b></button></div></section>

        <section class="modal-scrim help-scrim"><div class="help-panel glass-panel"><header class="panel-header"><div><span class="eyebrow">ШПАРГАЛКА ИСПЫТАТЕЛЯ</span><h2>КНОПКИ.</h2></div><button class="close-button" data-action="close-help" aria-label="Закрыть справку">×</button></header><div class="help-grid">${Object.entries({WASD:'ходить',Space:'прыжок',Shift:'красться',Alt:'бежать',V:'сменить камеру',ЛКМ:'огонь',ПКМ:'прицел',R:'режим огня',F:'пополнить боезапас','1—7':'слоты',Tab:'рюкзак','B / E':'мастерская / у сборки',O:'настройки',Esc:'меню / закрыть'}).map(([k,v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('')}</div><p>Если браузер не захватывает мышь, держи среднюю кнопку для обзора.</p></div></section>

        <div class="inventory-full"><div class="inventory-full-card"><span class="eyebrow">РЮКЗАК / 7 ЯЧЕЕК</span><h2>С ЧЕМ ПРИШЛИ.</h2>${invItems}<button data-action="close-inventory" class="button-primary" type="button">ЗАКРЫТЬ <b>↗</b></button></div></div>
        <div class="toast-area" aria-live="polite"></div>
      </div>`;
  }

  private bindEvents() {
    this.root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      const button = target.closest<HTMLElement>('[data-action], [data-weapon], [data-slot], [data-quality]');
      if (!button) return;
      if (button.dataset.slot !== undefined) {
        if (this.gameStarted) this.hooks.onSlot(Number(button.dataset.slot));
        return;
      }
      if (button.dataset.weapon) { this.start(button.dataset.weapon as WeaponId); return; }
      if (button.dataset.quality) {
        this._quality = button.dataset.quality;
        this.root.querySelectorAll('[data-quality]').forEach((item) => item.classList.toggle('selected', (item as HTMLElement).dataset.quality === this._quality));
        this.saveSettings();
        return;
      }
      const action = button.dataset.action;
      if (!action) return;
      if (action === 'workshop-open') this.show('workshop');
      else if (action === 'settings-open') this.show('settings');
      else if (action === 'help') this.show('help');
      else if (action === 'respawn') { this.hooks.onRespawn(); this.show(null); }
      else if (['workshop-close','settings-close','close-help','resume','close-inventory'].includes(action)) this.show(null);
    });

    this.root.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => input.addEventListener('input', () => {
      const key = input.dataset.setting;
      const value = Number(input.value);
      if (key === 'sensitivity') {
        this._sensitivity = value;
        this.require('.sensitivity-value').textContent = `${value.toFixed(2)}×`;
      } else if (key === 'volume') {
        this._volume = value;
        this.require('.volume-value').textContent = `${Math.round(value * 100)}%`;
      }
      this.saveSettings();
    }));
  }

  private start(weapon: WeaponId) {
    if (this.gameStarted) return;
    this.gameStarted = true;
    this.startScreen.inert = true;
    this.require('.topbar').inert = this.require('.bottom-hud').inert = false;
    this.startScreen.classList.add('leaving');
    this.startScreen.inert = true;
    window.setTimeout(() => this.startScreen.classList.add('gone'), 640);
    this.hooks.onStart(weapon);
    this.flashToast(`${WEAPONS[weapon].name} · ладно, поехали`, 'weapon');
  }

  get panel() { return this.currentPanel; }
  selectSlot(index: number) {
    if (this.gameStarted && Number.isInteger(index) && index >= 0 && index < this.slots.length) {
      this.hooks.onSlot(index);
    }
  }
  show(panel: Panel | null) {
    if (!this.started || panel === this.currentPanel) return;
    this.currentPanel = panel;
    for (const [key, el] of Object.entries(this.panels)) {
      el.inert = key !== panel;
      el.classList.toggle('open', key === panel);
    }
    this.require('.topbar').inert = this.require('.bottom-hud').inert = !!panel;
    this.hooks.onPanel(panel);
    if (panel) this.panels[panel].querySelector('button')?.focus({preventScroll:true});
  }

  setWeapon(info: WeaponInfo, mode: FireMode) {
    this.weaponName.textContent = info.name;
    this.weaponMode.textContent = MODE_LABEL[mode];
    this.ammoValue.textContent = String(info.ammo);
    this.require('.hud-ammo-block small').textContent = info.ammo === 0 ? 'F · ПОПОЛНИТЬ' : ({dm72:'ПАТРОНОВ', rtx:'ЯИЦ',potatnik:'КЛУБНЕЙ'})[info.id];
    this.heatBar.style.width = `${info.heat}%`;
    this.heatBar.style.background = info.heat > 76 ? '#fa7054' : '#b8f35b';
    this.root.querySelector('.temp-value')!.textContent = info.heat > 76 ? 'Горячо' : info.heat > 30 ? 'Разогрето' : 'Нормально';
    this.slots.forEach(slot => slot.classList.toggle('active', slot.dataset.weapon === info.id));
    const icons: Record<WeaponId, string> = { dm72: '↗', rtx: '◉', potatnik: '✳' };
    this.root.querySelector('.hud-weapon-icon')!.textContent = icons[info.id];
  }

  setEnvironment(environment: EnvironmentState) {
    this.clockText.textContent = environment.clockText;
    this.weatherText.textContent = environment.weather;
    this.nightShade.style.opacity = String(Math.max(0, 1 - environment.daylight) * 0.29);
    this.root.querySelector('.sun-icon')!.textContent = environment.daylight > 0.7 ? '☼' : environment.daylight > 0.25 ? '◐' : '☾';
  }

  setPlayer(input: PlayerInput) {
    this.speedText.textContent = input.velocity.toFixed(1);
    this.lockBadge.classList.toggle('hidden', input.locked || !this.gameStarted || !!this.panel);
    this.require('.crouch-indicator').hidden = !input.crouching;
    this.require('.view-mode').hidden = !input.thirdPerson;
  }

  setBuildCount(count: number, limit: number) {
    this.require('.mission-meta b').textContent = `${count} / ${limit}`;
    this.require('.mission-progress span').style.width = `${count / limit * 100}%`;
  }

  setNearWorkshop(near: boolean) { this.prompt.classList.toggle('visible', near && this.started && !this.panel); }

  setFPS(fps: number) {
    this.fpsText.textContent = String(fps);
    this.fpsText.parentElement?.classList.toggle('fps-low', fps < 30);
  }

  private saveSettings() {
    this.hooks.onSettings();
    try { localStorage.setItem('postroy-hren-settings-v1', JSON.stringify({ sensitivity: this._sensitivity, volume: this._volume, quality: this._quality })); } catch { /* optional */ }
  }

  private restoreSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem('postroy-hren-settings-v1') ?? '{}') as { sensitivity?: number; volume?: number; quality?: string };
      if (typeof saved?.sensitivity === 'number' && saved.sensitivity >= 0.3 && saved.sensitivity <= 2.2) this._sensitivity = saved.sensitivity;
      if (typeof saved?.volume === 'number' && saved.volume >= 0 && saved.volume <= 1) this._volume = saved.volume;
      if (saved?.quality && ['balanced','high','ultra'].includes(saved.quality)) this._quality = saved.quality;
      this.root.querySelector<HTMLInputElement>('[data-setting="sensitivity"]')!.value = String(this._sensitivity);
      this.root.querySelector<HTMLInputElement>('[data-setting="volume"]')!.value = String(this._volume);
      this.require('.sensitivity-value').textContent = `${this._sensitivity.toFixed(2)}×`;
      this.require('.volume-value').textContent = `${Math.round(this._volume * 100)}%`;
      this.root.querySelectorAll<HTMLElement>('[data-quality]').forEach((item) => item.classList.toggle('selected', item.dataset.quality === this._quality));
    } catch { /* defaults are already set */ }
  }

  private flashToast(message: string, type = 'default') {
    const area = this.require('.toast-area');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    area.appendChild(toast);
    window.setTimeout(() => toast.classList.add('toast-out'), 2600);
    window.setTimeout(() => toast.remove(), 3000);
  }

  toast(message: string) { this.flashToast(message); }
  get started() { return this.gameStarted; }
  get sensitivity() { return this._sensitivity; }
  get volume() { return this._volume; }
  get quality() { return this._quality; }

  dispose() { this.root.replaceChildren(); }
}
