'use client';
import { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Box,
  Check,
  ChevronDown,
  CircuitBoard,
  Cpu,
  Droplets,
  Eye,
  EyeOff,
  Fan,
  GitCompareArrows,
  HardDrive,
  Laptop,
  MemoryStick,
  Monitor,
  PcCase,
  Snowflake,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { DesktopBuild } from '@/lib/desktop-build';
import {
  branches,
  levels,
  menuRoot,
  systemRoot,
  systemRoots,
  type LevelId,
} from '@/lib/levels';
import { categories, type Category } from '@/lib/manifest';
import { brandStyle, hueOfLevel, hueOfSystem, hueStyle } from '@/lib/palette';
import {
  caseSystem,
  componentsIn,
  fittedName,
  installedLevels,
  makerTag,
  products,
  rowSystem,
  stepName,
  systemsIn,
  type MenuId,
} from '@/lib/part-menu';

const rowIcon: Record<string, typeof Box> = {
  Motherboard: CircuitBoard,
  'System board': CircuitBoard,
  'Logic board': CircuitBoard,
  Processor: Cpu,
  'Apple Silicon': Cpu,
  Memory: MemoryStick,
  'Power supply': Zap,
  Battery: BatteryCharging,
  Cooling: Fan,
  Storage: HardDrive,
  Display: Monitor,
};

const machines: Record<string, { thing: string; body: string }> = {
  pc: { thing: 'PC', body: 'ATX tower' },
  legion: { thing: 'laptop', body: 'Covers, keyboard and hinges' },
  macbook: { thing: 'MacBook', body: 'Covers, keyboard and hinges' },
};

type Props = {
  level: LevelId;
  build: DesktopBuild;
  visible: Category[];
  hidden: string[];
  shownMenu: MenuId | null;
  onOpenMenu: (menu: MenuId) => void;
  onNavigate: (level: LevelId) => void;
  onToggleCategory: (category: Category) => void;
  onToggleAll: () => void;
  onSetConceptVisible: (
    id: string,
    category: Category,
    visible: boolean,
  ) => void;
  onSelectConcept: (id: string) => void;
  onCompare: () => void;
  /** Open the build workspace. */
  onBuild: () => void;
  onClose: () => void;
};

/**
 * The rail: one row per part of the machine, holding its products, their
 * scales and its eye.
 *
 * An eye hides what is on the stage, so the rows carry them only while the
 * whole machine is there. Inside a part, the same controls are listed under
 * that part instead, for the systems it is made of: hiding "Board" inside a
 * graphics card hides the card's own board, not the motherboard.
 */
export default function PartsList(props: Props) {
  const { level, build, shownMenu, onOpenMenu, onNavigate } = props;
  const machine = systemRoot(level);
  const whole = level === machine;
  const installed = installedLevels(build);
  const { thing, body } = machines[machine];

  const rows = branches(machine);
  // The product you are inside, folded away by a second click on it. Going to
  // another scale unfolds it again.
  const [folded, setFolded] = useState<LevelId | null>(null);
  if (folded && folded !== level) setFolded(null);
  const list = useRef<HTMLUListElement>(null);
  // A row low in the rail opens below the fold, so bring what it holds up.
  useEffect(() => {
    list.current
      ?.querySelector('.part-body')
      ?.closest('.part')
      ?.scrollIntoView({ block: 'nearest' });
  }, [shownMenu]);

  const eye = (system: Category | null, label: string) => {
    if (!whole) return null;
    if (!system)
      return (
        <span
          className="part-eye built-in"
          title={`${label} is part of the board here, and hides with it`}
        >
          {isShown(props, 'Board') ? <Eye size={16} /> : <EyeOff size={16} />}
        </span>
      );
    return <SystemEye {...props} system={system} label={label} />;
  };

  /** One row, open or closed. */
  const row = (
    menu: MenuId,
    label: string,
    name: string,
    Icon: typeof Box,
    system: Category | null,
    here: boolean,
    content: React.ReactNode,
  ) => {
    const open = shownMenu === menu;
    const off = whole && !isShown(props, system ?? 'Board');
    return (
      <li
        key={label}
        className={'part' + (here ? ' here' : '') + (off ? ' off' : '')}
        style={hueStyle(
          menu === 'case' ? 'chassis' : hueOfLevel(menu as LevelId),
        )}
      >
        <div className="part-row">
          <button
            className="part-head"
            aria-expanded={open}
            onClick={() => onOpenMenu(open ? 'none' : menu)}
          >
            <Icon size={18} strokeWidth={1.7} />
            <span>
              <strong>{label}</strong>
              <small>{off ? 'Hidden' : name}</small>
            </span>
          </button>
          {eye(system, label)}
        </div>
        {open && <div className="part-body">{content}</div>}
      </li>
    );
  };

  return (
    <>
      <MachinePicker
        machine={machine}
        whole={whole}
        onNavigate={onNavigate}
        onClose={props.onClose}
      />
      <div className="parts-heading">
        <h2>Parts in this {thing}</h2>
        {whole && <ToggleAll {...props} />}
      </div>
      <ul
        className="parts"
        ref={list}
        style={{ '--rows': rows.length + 1 } as React.CSSProperties}
      >
        {rows.map((branch) => {
          const system = rowSystem(branch);
          const here = menuRoot(level) === branch.root;
          const items = products(branch);
          const current = items.find((p) => p.levels.includes(level));
          // The product whose scales are laid out: the one on the stage, or
          // the one this machine has fitted.
          const expanded =
            current ??
            items.find((p) => machine !== 'pc' || installed.has(p.root));
          return row(
            branch.root,
            branch.label,
            fittedName(branch, build),
            rowIcon[branch.label] ?? Box,
            system,
            here,
            <>
              {items.map((product) => (
                <div key={product.root}>
                  <button
                    className={
                      'product' +
                      (product === current ? ' current' : '') +
                      (!current &&
                      machine === 'pc' &&
                      installed.has(product.root)
                        ? ' installed'
                        : '')
                    }
                    aria-current={level === product.root ? 'true' : undefined}
                    title={`${levels[product.root].name}: ${levels[product.root].summary}`}
                    aria-expanded={product === current ? !folded : undefined}
                    onClick={() => {
                      if (product === current) setFolded(folded ? null : level);
                      else onNavigate(product.root);
                    }}
                  >
                    <ProductTag
                      id={product.root}
                      icon={rowIcon[branch.label]}
                    />
                    <span className="product-name">
                      {product.name}
                      <small>{product.note}</small>
                    </span>
                    {product === current && <ChevronDown size={13} />}
                  </button>
                  {product === expanded &&
                    !folded &&
                    product.levels.length > 1 && (
                      <div className="steps">
                        {product.levels.map((id) => (
                          <button
                            key={id}
                            aria-current={id === level ? 'true' : undefined}
                            title={levels[id].summary}
                            onClick={() => onNavigate(id)}
                          >
                            {stepName(branch, product, id)}
                          </button>
                        ))}
                      </div>
                    )}
                  {product === current && !folded && <InView {...props} />}
                </div>
              ))}
              {whole && system && (
                <Components {...props} system={system} heading />
              )}
            </>,
          );
        })}
        {row(
          'case',
          machine === 'pc' ? 'Case' : 'Body',
          body,
          machine === 'pc' ? PcCase : Laptop,
          caseSystem,
          false,
          whole ? (
            <Components {...props} system={caseSystem} />
          ) : (
            <button className="product" onClick={() => onNavigate(machine)}>
              <span>Show the whole {thing}</span>
            </button>
          ),
        )}
      </ul>
      <div className="rail-actions">
        <button className="build-button" onClick={props.onBuild}>
          <Wrench size={15} />
          Build a PC
        </button>
        <button className="compare-button" onClick={props.onCompare}>
          <GitCompareArrows size={15} />
          Compare
        </button>
      </div>
    </>
  );
}

/** What a product with no maker's tag shows instead, where its row has two. */
const productIcon: Partial<Record<LevelId, typeof Box>> = {
  cooler: Snowflake,
  liquid: Droplets,
  nvme: MemoryStick,
};

/** A small mark before a product's name: its maker's, or what it is. */
function ProductTag({ id, icon }: { id: LevelId; icon?: typeof Box }) {
  const maker = makerTag(id);
  if (maker)
    return (
      <i
        className="product-tag"
        style={brandStyle(maker.brand)}
        aria-hidden="true"
      >
        {maker.text}
      </i>
    );
  const Icon = productIcon[id] ?? icon ?? Box;
  return (
    <i className="product-tag" aria-hidden="true">
      <Icon size={13} />
    </i>
  );
}

/** The machine on show, and the way to the other two. */
function MachinePicker({
  machine,
  whole,
  onNavigate,
  onClose,
}: {
  machine: LevelId;
  whole: boolean;
  onNavigate: (level: LevelId) => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const Icon = machine === 'pc' ? PcCase : Laptop;
  // Gone on a click or a Tab elsewhere, or Escape. The keys are caught on the
  // way down, so closing this does not also clear the selection.
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('focusin', away);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('focusin', away);
      document.removeEventListener('keydown', key, true);
    };
  }, [open]);
  return (
    <div className="machine" ref={box}>
      <button
        ref={toggle}
        className={'machine-toggle' + (whole ? ' active' : '')}
        aria-expanded={open}
        aria-label={`Choose a machine: ${levels[machine].name}`}
        onClick={() => setOpen(!open)}
      >
        <Icon size={19} strokeWidth={1.7} />
        <span>{levels[machine].name}</span>
        <ChevronDown size={16} />
      </button>
      <button
        className="mobile-close"
        aria-label="Close parts"
        onClick={onClose}
      >
        <X size={17} />
      </button>
      {open && (
        <div className="system-picker">
          {systemRoots.map((root) => {
            const RootIcon = root === 'pc' ? PcCase : Laptop;
            return (
              <button
                key={root}
                aria-current={root === machine ? 'true' : undefined}
                onClick={() => {
                  setOpen(false);
                  onNavigate(root);
                }}
              >
                <RootIcon size={17} strokeWidth={1.7} />
                <span>{levels[root].name}</span>
                {root === machine && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Whether any of a system is on the stage. Its components can also be hidden
 * one at a time, from here or from the part card.
 */
function isShown(
  { level, visible, hidden }: Pick<Props, 'level' | 'visible' | 'hidden'>,
  system: Category,
) {
  return (
    visible.includes(system) &&
    componentsIn(level).some(
      (c) => c.category === system && !hidden.includes(c.id),
    )
  );
}

function SystemEye({
  system,
  label,
  ...props
}: Props & { system: Category; label: string }) {
  const shown = isShown(props, system);
  const action = `${shown ? 'Hide' : 'Show'} ${label}`;
  return (
    <button
      className="part-eye"
      aria-label={action}
      title={action}
      onClick={() => {
        // Switched on, but with every component hidden: bring those back.
        if (!shown && props.visible.includes(system))
          for (const c of componentsIn(props.level))
            if (c.category === system)
              props.onSetConceptVisible(c.id, system, true);
        if (shown || !props.visible.includes(system))
          props.onToggleCategory(system);
      }}
    >
      {shown ? <Eye size={16} /> : <EyeOff size={16} />}
    </button>
  );
}

function ToggleAll({
  visible,
  onToggleAll,
}: Pick<Props, 'visible' | 'onToggleAll'>) {
  return (
    <button className="toggle-all" onClick={onToggleAll}>
      {visible.length === categories.length ? 'Hide all' : 'Show all'}
    </button>
  );
}

/** What the open part is made of, to hide a system or a component of it. */
function InView(props: Props) {
  const [unfolded, setUnfolded] = useState<Category | null>(null);
  const systems = systemsIn(props.level);
  return (
    <div className="in-view">
      <div className="in-view-heading">
        <h3>Showing</h3>
        <ToggleAll {...props} />
      </div>
      {systems.map((system) => {
        const open = unfolded === system;
        const shown = isShown(props, system);
        return (
          <div
            key={system}
            className={shown ? undefined : 'off'}
            style={hueStyle(hueOfSystem(system))}
          >
            <div className="in-view-row">
              <button
                aria-expanded={open}
                onClick={() => setUnfolded(open ? null : system)}
              >
                <ChevronDown size={13} />
                <span>{system}</span>
              </button>
              <SystemEye {...props} system={system} label={system} />
            </div>
            {open && <Components {...props} system={system} all />}
          </div>
        );
      })}
    </div>
  );
}

/** One system's components at this scale, each with a switch. */
function Components({
  level,
  system,
  visible,
  hidden,
  all = false,
  heading = false,
  onSelectConcept,
  onSetConceptVisible,
}: Props & {
  system: Category;
  /** List a lone component too, where no eye beside it says the same. */
  all?: boolean;
  /** Set the switches apart from the products listed above them. */
  heading?: boolean;
}) {
  const parts = componentsIn(level).filter((c) => c.category === system);
  if (parts.length < 2 && !all) return null;
  const list = (
    <ul className="components">
      {parts.map((c) => {
        const shown = visible.includes(system) && !hidden.includes(c.id);
        return (
          <li key={c.id}>
            <button onClick={() => onSelectConcept(c.id)}>{c.shortName}</button>
            <Switch
              size="sm"
              checked={shown}
              onCheckedChange={(checked) =>
                onSetConceptVisible(c.id, system, checked)
              }
              aria-label={(shown ? 'Hide ' : 'Show ') + c.name}
            />
          </li>
        );
      })}
    </ul>
  );
  if (!heading) return list;
  return (
    <div className="in-view fitted">
      <div className="in-view-heading">
        <h3>Showing</h3>
      </div>
      {list}
    </div>
  );
}
