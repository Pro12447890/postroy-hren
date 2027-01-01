import { CATEGORIES, PARTS, PAINTS, PART_IDS, PRESETS, isPart, isPaint } from '../game/parts';
import { LIMIT, VehicleWorkshop } from '../game/workshop';
import { AssemblyPreview } from '../game/preview';

const categories = ['Все', ...CATEGORIES];
const glyphs = ['▦', '◉', '»', '✈', '⌖', '✳'];
const presets = { plane: 'Самолёт', tank: 'Танк', rocket: 'Ракета', empty: 'С нуля' };
const axes = ['X', 'Y', 'Z'] as const;

export function workshopMarkup() {
  const catalog = PART_IDS.map(id => {
    const p = PARTS[id];
    return `<button type="button" class="part-card" data-part="${id}" title="Добавить: ${p.name}">
      <span class="part-icon">${glyphs[CATEGORIES.indexOf(p.category)]}</span>
      <span class="part-info"><b>${p.name}</b><small>${p.category} · ${p.mass} кг${p.thrust ? ` · ${p.thrust} Н` : ''}</small></span>
      <span class="part-price">${p.cost} ₽</span></button>`;
  }).join('');
  return `<section class="modal-scrim workshop-scrim" role="dialog" aria-modal="true" aria-label="Мастерская">
    <div class="workshop-panel glass-panel">
      <header class="panel-header"><div><span class="eyebrow">ЗАНУДОВО / АНГАР 04</span>
        <h2>МАСТЕРСКАЯ <em>ЧУДЕС.</em></h2><p>Выбери основу или начни с нуля. Гусеницы на ракете? Никто не запрещал.</p></div>
        <button class="close-button" data-action="workshop-close" aria-label="Вернуться в игру">×</button></header>
      <div class="workshop-layout">
        <div class="parts-column">
          <div class="section-caption"><b>КАТАЛОГ / <output class="catalog-count">${PART_IDS.length}</output></b><button class="button-quiet" data-edit="random">⚄ Наугад</button></div>
          <input type="search" aria-label="Поиск детали" class="part-search" placeholder="Поиск: сопло, гусеница, утка…" maxlength="60" autocomplete="off">
          <div class="part-categories">${categories.map((c,i) => `<button class="button-quiet" data-category="${i}" aria-pressed="${i===0}">${c}</button>`).join('')}</div>
          <div class="parts-list">${catalog}<p class="no-results" hidden>Нет совпадений. Попробуй другую категорию.</p></div>
        </div>
        <div class="build-column">
          <div class="preset-row">${Object.entries(presets).map(([k,v]) => `<button class="button-quiet" data-preset="${k}" title="Заменить сборку. Можно отменить">${v}</button>`).join('')}</div>
          <div class="build-preview"><canvas class="assembly-canvas" aria-label="Техника в 3D. Перетаскивай для обзора, нажми на деталь для выбора"></canvas>
            <span class="preview-label">ТЯНИ ДЛЯ ОБЗОРА · КОЛЕСО — МАСШТАБ</span><button class="button-quiet fit" data-edit="fit">В кадр</button>
            <span class="empty-build" hidden>Выбери первую деталь слева</span>
          </div>
          <div class="build-stats">${[['mass','Масса'],['thrust','Тяга'],['price','Стоимость'],['parts','Детали']].map(([id,label]) => `<span><small>${label}</small><b class="stat-${id}"></b></span>`).join('')}</div>
          <div class="selection"><select class="piece-select" aria-label="Выбранная деталь"></select><button class="button-quiet remove" data-edit="remove">Убрать</button></div>
          <div class="axis-controls">${axes.map((a,i) => `<div><b>${a}</b><button data-move="-${i+1}" aria-label="${a} минус 0,5 метра">−</button><output></output><button data-move="${i+1}" aria-label="${a} плюс 0,5 метра">+</button><button data-turn="${i}" aria-label="Поворот по ${a} на 90 градусов">↻ 0°</button></div>`).join('')}</div>
          <div class="paint-row"><label><input type="checkbox" class="paint-single"> Только деталь</label><div class="paint-swatches">${Object.entries(PAINTS).map(([id,p]) => `<button class="paint-chip" data-paint="${id}" title="${p.name}" aria-label="${p.name}" style="--paint:#${p.color.toString(16).padStart(6,'0')}"><span></span></button>`).join('')}</div></div>
          <div class="build-action-row"><button class="button-quiet" data-edit="undo">↶ Отмена</button><button class="button-quiet" data-edit="rotate">Сборка ↻ 45°</button><button class="button-primary" data-edit="export">Чертёж ↓ JSON</button></div>
          <div class="save-note" role="status"></div>
        </div>
      </div>
    </div></section>`;
}

export class WorkshopPanel {
  private readonly search: HTMLInputElement;
  private readonly select: HTMLSelectElement;
  private readonly single: HTMLInputElement;
  private category = 0;
  private preview?: AssemblyPreview;
  private active = false;

  constructor(private root: HTMLElement, private shop: VehicleWorkshop) {
    this.search = root.querySelector('.part-search')!;
    this.select = root.querySelector('.piece-select')!;
    this.single = root.querySelector('.paint-single')!;
    this.search.addEventListener('input', () => this.filter());
    this.single.addEventListener('change', () => this.paintState());
    this.select.addEventListener('change', () => {
      this.shop.select(Number(this.select.value));
      if (this.active) this.preview?.sync();
    });
    root.addEventListener('click', event => {
      const button = (event.target as Element).closest('button');
      if (!button || !this.active) return;
      const { category, part, paint, preset, move, turn, edit } = button.dataset;
      if (category !== undefined) { this.category = Number(category); this.filter(); }
      if (isPart(part)) this.shop.addPart(part);
      if (isPaint(paint)) this.shop.setPaint(paint, this.single.checked);
      if (preset === 'empty' || (preset && Object.hasOwn(PRESETS, preset))) {
        this.shop.preset(preset as keyof typeof presets); this.preview?.fit();
      }
      if (move) this.shop.move((Math.abs(Number(move)) - 1) as 0 | 1 | 2, Number(move));
      if (turn !== undefined) this.shop.turn(Number(turn) as 0 | 1 | 2);
      switch (edit) {
        case 'fit': this.preview?.fit(); break;
        case 'undo': this.shop.undo(); break;
        case 'rotate': this.shop.rotate(); break;
        case 'remove': this.shop.removeSelected(); break;
        case 'random': this.shop.randomize(); break;
        case 'export': this.shop.downloadBuild(); break;
      }
    });
  }

  show(visible: boolean) {
    this.active = visible;
    if (!visible) return;
    this.preview ??= new AssemblyPreview(this.root.querySelector('canvas')!, this.shop);
    this.refresh();
  }

  private filter() {
    const normalize = (text: string) => text.toLowerCase().replaceAll('ё','е').trim();
    const query = normalize(this.search.value);
    let count = 0;
    this.root.querySelectorAll<HTMLElement>('[data-category]').forEach((b,i) => b.setAttribute('aria-pressed', String(this.category === i)));
    this.root.querySelectorAll<HTMLElement>('[data-part]').forEach(button => {
      const id = button.dataset.part;
      if (!isPart(id)) return;
      const p = PARTS[id];
      button.hidden = (this.category !== 0 && p.category !== categories[this.category]) || !normalize(`${p.name} ${p.category} ${id}`).includes(query);
      if (!button.hidden) count++;
    });
    this.root.querySelector('.catalog-count')!.textContent = String(count);
    this.root.querySelector<HTMLElement>('.no-results')!.hidden = count > 0;
    this.root.querySelector('.parts-list')!.scrollTop = 0;
  }

  private paintState() {
    const color = (this.single.checked && this.shop.current?.paint) || this.shop.paint;
    this.root.querySelectorAll<HTMLElement>('[data-paint]').forEach(chip => {
      const active = chip.dataset.paint === color;
      chip.classList.toggle('selected', active); chip.setAttribute('aria-pressed', String(active));
    });
  }

  refresh() {
    const { current, selected, parts, saved } = this.shop;
    const stats = this.shop.stats();
    const text = (name: string, value: string) => { this.root.querySelector(name)!.textContent = value; };
    text('.stat-mass', `${stats.mass} кг`); text('.stat-thrust', `${stats.thrust} Н`);
    text('.stat-price', `${stats.price.toLocaleString('ru-RU')} ₽`); text('.stat-parts', `${parts.length} / ${LIMIT}`);
    this.select.replaceChildren(...parts.map((part,i) => new Option(`${i+1}. ${PARTS[part.id].name}`, String(i))));
    this.select.selectedIndex = selected;
    this.select.disabled = this.single.disabled = !current;
    if (!current) this.single.checked = false;
    this.root.querySelector<HTMLElement>('.empty-build')!.hidden = !!current;
    this.root.querySelectorAll<HTMLButtonElement>('[data-move], [data-turn], .remove').forEach(b => b.disabled = !current);
    this.root.querySelectorAll<HTMLButtonElement>('[data-part], [data-edit="random"]').forEach(b => b.disabled = parts.length >= LIMIT);
    this.root.querySelector<HTMLButtonElement>('[data-edit="undo"]')!.disabled = !this.shop.canUndo;
    this.root.querySelectorAll<HTMLElement>('.axis-controls output').forEach((o,i) => {
      o.textContent = current ? current.at[i].toFixed(1) : '—';
      text(`[data-turn="${i}"]`, `↻ ${(current?.turns[i] ?? 0) * 90}°`);
    });
    this.paintState();
    text('.save-note', !saved ? 'Автосохранение недоступно. Скачай чертёж.' : parts.length === LIMIT ? 'Достигнут лимит деталей' : 'Шаг 0,5 м · Автосохранение в этом браузере');
    this.preview?.sync();
  }

  dispose() { this.preview?.dispose(); }
}
