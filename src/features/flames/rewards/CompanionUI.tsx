/**
 * Legendary Companions screens inside Friends → Flame Wallet:
 *   /friends/wallet/companions              the Sanctuary of my companion (the Shop if I have none)
 *   /friends/wallet/companions/shop         Companion Shop
 *   /friends/wallet/companions/shop/:id     one companion: every evolution stage, abilities, accessories, then naming and adoption
 *   /friends/wallet/companions/:id          the Sanctuary of a companion I own
 * Plus the public showcase shown on profiles.
 */
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Award, ChevronLeft, ChevronRight, Droplets, Eye, Gamepad2, Hand, History, Lock, PawPrint, Pencil, Play, ShoppingBag, Sparkles, Star, Store, Utensils, Wand2, X,
} from 'lucide-react';
import { Modal } from '../../../components/Modal';
import { DemoBadge, EmptyState, Panel, Pill, Segmented, Toggle } from '../../../components/ui';
import { useToast } from '../../../components/feedback';
import { navigate } from '../../../lib/router';
import { cx } from '../../../lib/util';
import { useFlames } from '../FlamesProvider';
import {
  ACCESSORIES, ACCESSORY_BY_ID, ACHIEVEMENTS, ANIMATIONS, COMPANION_BY_ID, COMPANIONS, FOOD_BY_ID, FOODS, STAGE_COUNT, STAGE_THEMES, type CompanionDef,
} from './catalog';
import { CompanionArt } from './CompanionArt';
import { EVO_FIELDS, evoReq, priceOf, unlockEarnedOf, type CareKind } from './economy';
import {
  accessoryStage, accessoryUnlocked, careReadyAt, companionName, companionOf, earnedAchievements, EVO_LABEL, evolutionProgress, hungerLabel, metersNow, moodLabel,
  NAME_MAX, nameProblem, normalizeName, ownedCompanions, REASON_TEXT, safeName, thirstLabel, type CareEntry, type Companion,
} from './logic';
import { useRewards, useShowcase } from './RewardsProvider';
import './rewards.css';

const pts = (n: number) => `${n.toLocaleString()} pts`;
const when = (at: number) => new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
const day = (at: number) => new Date(at).toLocaleDateString([], { dateStyle: 'medium' });
const stageName = (c: CompanionDef, stage: number) => c.stages[Math.min(STAGE_COUNT, Math.max(1, stage)) - 1].name;

function useErrors() {
  const toast = useToast();
  return (err: unknown) => toast(err instanceof Error ? err.message : 'That didn’t work. Please try again.', 'error');
}

/** Re-renders every 30 s so cooldowns and meters stay current. */
function useNow(): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

function waitLabel(ms: number): string {
  const min = Math.ceil(ms / 60_000);
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

// ─── Entry ────────────────────────────────────────────────────────────────────

export function CompanionsTab({ sub = [] }: { sub?: string[] }) {
  const r = useRewards();
  const [first, second] = sub;
  const mine = ownedCompanions(r.owned);
  const hasCompanion = mine.length > 0;
  let view: JSX.Element;
  let section: 'sanctuary' | 'shop' = 'shop';
  if (first === 'shop') view = <CompanionShop selected={second && COMPANION_BY_ID.has(second) ? second : undefined} />;
  else if (first && COMPANION_BY_ID.has(first)) {
    if (r.owned[`companion_${first}`]) { view = <Sanctuary id={first} />; section = 'sanctuary'; } else view = <CompanionShop selected={first} />;
  } else if (!r.ready) view = <p className="muted rw-loading">Loading your companions…</p>;
  else if (r.activeCompanionId) { view = <Sanctuary id={r.activeCompanionId} />; section = 'sanctuary'; } else view = <CompanionShop />;
  return (
    <div className="rw-root">
      {hasCompanion && (
        <nav className="rw-subnav" aria-label="Legendary Companions">
          <a href="#/friends/wallet/companions" className={cx(section === 'sanctuary' && 'active')} aria-current={section === 'sanctuary' ? 'page' : undefined}><PawPrint size={14} aria-hidden="true" /> Sanctuary</a>
          <a href="#/friends/wallet/companions/shop" className={cx(section === 'shop' && 'active')} aria-current={section === 'shop' ? 'page' : undefined}><Store size={14} aria-hidden="true" /> Companion Shop</a>
        </nav>
      )}
      {view}
    </div>
  );
}

// ─── Shop ─────────────────────────────────────────────────────────────────────

function CompanionShop({ selected }: { selected?: string }) {
  const r = useRewards();
  const flames = useFlames();
  const mine = ownedCompanions(r.owned);
  const slotsLeft = Math.max(0, r.eco.maxCompanions - mine.length);
  if (selected) return <ShopDetail id={selected} />;
  return (
    <>
      <section className="rw-hero" aria-label="Companion Shop">
        <div>
          <small className="rw-eyebrow">COMPANION SHOP {r.mode === 'demo' && <DemoBadge />}</small>
          <h2>Adopt a companion. Raise a legend.</h2>
          <p>Every companion starts as a baby and evolves through four forms as you feed it, give it water, play and keep caring for it. Preview every form, all the way to its final legendary appearance, then give it a name of your own when you adopt.</p>
          <div className="chip-row">
            <Pill tone="muted">{pts(flames.wallet.balance)} available</Pill>
            <Pill tone={slotsLeft ? 'blue' : 'green'}>{slotsLeft ? `You can adopt ${slotsLeft === 1 ? 'one companion' : `${slotsLeft} companions`}` : 'Your companion slot is filled'}</Pill>
          </div>
        </div>
        <div className="rw-hero-evo" aria-hidden="true">
          {[1, 4].map(s => <CompanionArt key={s} species="wolf" stage={s} size={s === 1 ? 96 : 150} />)}
        </div>
      </section>

      <Panel title="Available companions" subtitle="Tap “Preview evolution” to see every stage, its powers and accessories.">
        <ul className="rw-shop" aria-label="Companions for adoption">
          {COMPANIONS.map(c => {
            const owned = Boolean(r.owned[`companion_${c.id}`]);
            const price = priceOf(r.eco, 'companion', c.id);
            return (
              <li key={c.id} className={cx('rw-card rw-shop-card', owned && 'owned')} data-testid={`shop-${c.id}`}>
                <div className="rw-shop-art"><CompanionArt species={c.species} stage={1} size={112} label={`${c.title}, ${c.stages[0].name}`} /></div>
                <div className="rw-card-body">
                  <b>{c.title}</b>
                  <small>Starts as a {c.stages[0].name} · you choose its name</small>
                </div>
                <ol className="rw-evo-strip" aria-label={`${c.title} evolution stages`}>
                  {c.stages.map((st, i) => (
                    <li key={i} title={`Stage ${i + 1}: ${st.name}`}>
                      <CompanionArt species={c.species} stage={i + 1} size={40} still />
                      <span className="sr-only">Stage {i + 1}: {st.name}</span>
                    </li>
                  ))}
                </ol>
                <small className="rw-final">Final form: <b>{c.stages[3].name}</b></small>
                <div className="rw-card-foot">
                  {owned ? <Pill tone="green">In your Sanctuary</Pill> : price > 0 ? <span className="rw-price"><Sparkles size={13} aria-hidden="true" /> {pts(price)}</span> : <span className="muted small">Not available yet</span>}
                  <a className="btn btn-primary btn-sm" href={`#/friends/wallet/companions/shop/${c.id}`}><Eye size={14} aria-hidden="true" /> Preview evolution</a>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="rw-fine">Prices and evolution requirements are set by Legends Hangout and may change. An adopted companion is yours to keep, forever.</p>
      </Panel>
    </>
  );
}

/** Stage picker with artwork: used in the Shop preview and the Sanctuary. */
function StageTabs({ c, value, onChange, reached }: { c: CompanionDef; value: number; onChange: (s: number) => void; reached: number }) {
  return (
    <div className="rw-stage-tabs" role="tablist" aria-label="Evolution stages">
      {c.stages.map((st, i) => {
        const s = i + 1;
        const got = s <= reached;
        return (
          <button key={s} type="button" role="tab" aria-selected={value === s} className={cx('rw-stage-tab', value === s && 'active', got ? 'reached' : 'future')} onClick={() => onChange(s)} data-testid={`stage-tab-${s}`}>
            <CompanionArt species={c.species} stage={s} size={52} still dim={!got} />
            <span><b>Stage {s}</b><small>{st.name}</small></span>
            <em>{got ? (s === reached ? 'Current' : 'Unlocked') : s === STAGE_COUNT ? 'Final · preview' : 'Preview'}</em>
          </button>
        );
      })}
    </div>
  );
}

function ShopDetail({ id }: { id: string }) {
  const r = useRewards();
  const flames = useFlames();
  const c = COMPANION_BY_ID.get(id)!;
  const owned = r.owned[`companion_${id}`];
  const reached = owned ? companionOf(owned, r.eco).stage : 0;
  const [stage, setStage] = useState(1);
  const [naming, setNaming] = useState(false);
  const price = priceOf(r.eco, 'companion', id);
  const block = owned ? null : r.blocker('companion', id);
  const st = c.stages[stage - 1];
  const req = stage > 1 ? evoReq(r.eco, id, stage) : null;
  const theme = STAGE_THEMES[stage - 1];
  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [naming]);

  // Adoption, step 2: choose its name. Only reachable while it can be adopted.
  if (naming && !owned && !block) return <NamingStep c={c} price={price} onBack={() => setNaming(false)} />;

  return (
    <>
      <a className="btn btn-ghost btn-sm rw-back" href="#/friends/wallet/companions/shop"><ChevronLeft size={15} aria-hidden="true" /> All companions</a>
      <section className="rw-detail rw-preview" aria-label={`${c.title}: evolution preview`}>
        <div className={cx('rw-stage-view', `theme-${theme.key}`)}>
          <span className={cx('rw-stage-badge', stage <= reached ? 'reached' : 'future')} data-testid="preview-badge">
            {stage <= reached ? 'Unlocked form' : owned ? 'Future evolution · preview' : stage === 1 ? 'Starting form · preview' : stage === STAGE_COUNT ? 'Final legendary form · preview' : 'Future evolution · preview'}
          </span>
          <CompanionArt species={c.species} stage={stage} size={240} label={`${c.title}: stage ${stage}, ${st.name}`} />
          <div className="rw-stage-arrows">
            <button type="button" className="btn btn-ghost btn-sm" disabled={stage <= 1} onClick={() => setStage(s => s - 1)} aria-label="Previous stage"><ChevronLeft size={16} aria-hidden="true" /></button>
            <b data-testid="preview-stage-name">Stage {stage} · {st.name}</b>
            <button type="button" className="btn btn-ghost btn-sm" disabled={stage >= STAGE_COUNT} onClick={() => setStage(s => s + 1)} aria-label="Next stage"><ChevronRight size={16} aria-hidden="true" /></button>
          </div>
        </div>
        <div className="rw-detail-info">
          <small className="rw-eyebrow">LEGENDARY COMPANION</small>
          <h2>{c.title}</h2>
          <p>{c.personality}</p>
          <div className="chip-row">{c.traits.map(t => <Pill key={t} tone="muted">{t}</Pill>)}<Pill tone="blue">Loves {FOOD_BY_ID.get(c.favoriteFood)?.name}</Pill></div>
          <div className="rw-stage-card">
            <b>{st.name}</b>
            <p>{st.description}</p>
            <span className="rw-ability"><Wand2 size={14} aria-hidden="true" /> Power: {st.ability}</span>
            {req ? (
              <small className="muted">Evolves from stage {stage - 1} when: {EVO_FIELDS.filter(f => req[f] > 0).map(f => `${EVO_LABEL[f].toLowerCase()} ${req[f]}${f === 'careDays' ? '' : ' XP'}`).join(' · ')}</small>
            ) : <small className="muted">Every companion starts here.</small>}
          </div>
          {owned ? (
            <div className="rw-unlock"><Pill tone="green">In your Sanctuary</Pill><a className="btn btn-primary" href={`#/friends/wallet/companions/${id}`}><PawPrint size={15} aria-hidden="true" /> Visit {companionName(owned)}</a></div>
          ) : (
            <div className="rw-unlock">
              {price > 0 ? (
                <>
                  <span className="rw-price big"><Sparkles size={16} aria-hidden="true" /> {pts(price)}</span>
                  <button type="button" className="btn btn-primary" disabled={Boolean(block)} onClick={() => setNaming(true)} data-testid="adopt">{block === 'locked' ? <><Lock size={15} aria-hidden="true" /> Locked</> : <>Adopt and name <ChevronRight size={15} aria-hidden="true" /></>}</button>
                  {block === 'insufficient' && <small className="rw-req">You have {pts(flames.wallet.balance)} · {pts(price - flames.wallet.balance)} more needed. Keep your Flame Streaks going and share photos and videos to earn more.</small>}
                  {block === 'locked' && <small className="rw-req">Earn {pts(unlockEarnedOf(r.eco, 'companion', id))} in total to unlock.</small>}
                  {block === 'companion_limit' && <small className="rw-req">You already have a companion. For now each member raises one companion.</small>}
                </>
              ) : <span className="muted">Not available yet.</span>}
            </div>
          )}
        </div>
      </section>

      <Panel title="Full evolution path" subtitle="Every form this companion can reach. Switch stages to see each one up close.">
        <StageTabs c={c} value={stage} onChange={setStage} reached={reached} />
        <ol className="rw-path" aria-label="Stages and powers">
          {c.stages.map((s, i) => (
            <li key={i} className={cx(i + 1 === stage && 'active')}>
              <span className="rw-path-num">{i + 1}</span>
              <span><b>{s.name}</b><small>{s.ability}{i === STAGE_COUNT - 1 ? ' · final legendary form' : ''}</small></span>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel title="Accessories" subtitle={`What your ${c.title} can wear once adopted. Each unlocks at an evolution stage.`}>
        <ul className="rw-acc-list">
          {ACCESSORIES.map(a => (
            <li key={a.id}>
              <CompanionArt species={c.species} stage={Math.max(1, Math.min(STAGE_COUNT, accessoryStage(r.eco, a.id)))} accessory={a.id} size={64} still />
              <span><b>{a.name}</b><small>{a.description}</small></span>
              <Pill tone="muted">{Number.isFinite(accessoryStage(r.eco, a.id)) ? `Stage ${accessoryStage(r.eco, a.id)}` : 'Not available'}</Pill>
            </li>
          ))}
        </ul>
      </Panel>
    </>
  );
}

// ─── Naming ───────────────────────────────────────────────────────────────────

/** A glowing nameplate: the companion's name above its current form. */
function Nameplate({ name, form, placeholder, testid }: { name: string; form: string; placeholder?: boolean; testid?: string }) {
  return (
    <div className={cx('rw-nameplate', placeholder && 'placeholder')}>
      <b data-testid={testid}>{name}</b>
      <span>{form}</span>
    </div>
  );
}

/** Name input with live checking (the same checks the server makes). */
function NameField({ value, onChange, problem, showProblem, placeholder, inputRef, testid }: {
  value: string; onChange: (v: string) => void; problem: string | null; showProblem: boolean; placeholder: string;
  inputRef?: React.RefObject<HTMLInputElement>; testid: string;
}) {
  const id = useId();
  const length = [...normalizeName(value)].length;
  const err = showProblem && problem ? REASON_TEXT[problem] : null;
  return (
    <div className="rw-name-field">
      <label htmlFor={id}>Companion name</label>
      <input
        id={id} ref={inputRef} value={value} onChange={e => onChange(e.target.value)} maxLength={NAME_MAX * 2} placeholder={placeholder}
        autoComplete="off" autoCapitalize="words" spellCheck={false} enterKeyHint="done"
        aria-invalid={Boolean(err)} aria-describedby={`${id}-help`} data-testid={testid}
      />
      <div id={`${id}-help`} className="rw-name-help">
        <span className={cx(err && 'err')} role={err ? 'alert' : undefined}>{err ?? 'Letters and numbers, with spaces, apostrophes, hyphens or dots between them.'}</span>
        <span className={cx('rw-name-count', length > NAME_MAX && 'err')}>{length}/{NAME_MAX}</span>
      </div>
    </div>
  );
}

/** Adoption, step 2 of 2: the member names their companion, with a live preview, then pays. */
function NamingStep({ c, price, onBack }: { c: CompanionDef; price: number; onBack: () => void }) {
  const r = useRewards();
  const flames = useFlames();
  const toast = useToast();
  const onError = useErrors();
  const [raw, setRaw] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(1);
  const input = useRef<HTMLInputElement>(null);
  const name = normalizeName(raw);
  const problem = nameProblem(name);
  const example = c.exampleName ?? c.name;
  const shown = problem ? null : name;
  useEffect(() => { input.current?.focus(); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem || busy) return;
    setBusy(true);
    try {
      await r.buy('companion', c.id, name);
      toast(`${name} has joined your Sanctuary!`, 'success');
      navigate(`/friends/wallet/companions/${c.id}`);
    } catch (err) {
      onError(err);
      setBusy(false);
    }
  };

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm rw-back" onClick={onBack} disabled={busy}><ChevronLeft size={15} aria-hidden="true" /> Back to the evolution preview</button>
      <section className="rw-naming" aria-labelledby="rw-naming-title" data-testid="naming-step">
        <div className={cx('rw-naming-preview', `theme-${STAGE_THEMES[stage - 1].key}`)}>
          <span className={cx('rw-stage-badge', stage === 1 ? 'reached' : 'future')}>{stage === 1 ? 'Starting form' : stage === STAGE_COUNT ? 'Final legendary form · preview' : 'Future evolution · preview'}</span>
          <CompanionArt species={c.species} stage={stage} size={220} label={`${shown ?? c.title}, ${stageName(c, stage)}`} />
          <Nameplate name={shown ?? example} form={stageName(c, stage)} placeholder={!shown} testid="naming-preview-name" />
        </div>
        <form className="rw-naming-form" onSubmit={submit} noValidate>
          <small className="rw-eyebrow">ADOPTION · NAME YOUR COMPANION {r.mode === 'demo' && <DemoBadge />}</small>
          <h2 id="rw-naming-title">What will you call your {c.title}?</h2>
          <p className="muted">It keeps this name through every evolution. You can rename it later in the Sanctuary, for free.</p>
          <NameField value={raw} onChange={v => { setRaw(v); if (v.trim()) setTouched(true); }} problem={problem} showProblem={touched} placeholder={`For example: ${example}`} inputRef={input} testid="name-input" />
          {!raw && <button type="button" className="btn btn-ghost btn-sm rw-name-suggest" onClick={() => { setRaw(example); setTouched(true); }}>Use the example name “{example}”</button>}
          <ol className="rw-name-path" aria-label="Its name at every stage">
            {c.stages.map((st, i) => (
              <li key={i}>
                <button type="button" className={cx(stage === i + 1 && 'active')} aria-pressed={stage === i + 1} onClick={() => setStage(i + 1)}>
                  <CompanionArt species={c.species} stage={i + 1} size={40} still />
                  <span><b>{shown ?? example}</b><small>{st.name}</small></span>
                </button>
              </li>
            ))}
          </ol>
          <dl className="rw-naming-cost">
            <div><dt>Adoption</dt><dd>{pts(price)}</dd></div>
            <div><dt>Your balance after</dt><dd>{pts(Math.max(0, flames.wallet.balance - price))}</dd></div>
          </dl>
          <div className="rw-actions">
            <button type="submit" className="btn btn-primary" disabled={busy || (touched && Boolean(problem))} data-testid="confirm-adopt">
              <Sparkles size={15} aria-hidden="true" /> {busy ? 'Adopting…' : shown ? `Adopt ${shown} for ${pts(price)}` : `Adopt for ${pts(price)}`}
            </button>
          </div>
          <p className="rw-fine">Points are only taken once the name is accepted and the adoption is saved. Tapping twice never charges twice.</p>
        </form>
      </section>
    </>
  );
}

/** Rename in the Sanctuary: type a new name, then confirm. Free. */
function RenameDialog({ def, c, open, onClose }: { def: CompanionDef; c: Companion; open: boolean; onClose: () => void }) {
  const r = useRewards();
  const toast = useToast();
  const onError = useErrors();
  const [raw, setRaw] = useState(c.name);
  const [step, setStep] = useState<'edit' | 'confirm'>('edit');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) { setRaw(c.name); setStep('edit'); setTouched(false); } }, [open, c.name]);
  useEffect(() => { if (step === 'confirm') confirmBtn.current?.focus(); else input.current?.focus(); }, [step]);
  const name = normalizeName(raw);
  const problem = nameProblem(name) ?? (name === c.name ? 'same_name' : null);
  const form = stageName(def, c.stage);

  const review = (e?: FormEvent) => {
    e?.preventDefault();
    setTouched(true);
    if (!problem) setStep('confirm');
  };
  const save = async () => {
    setBusy(true);
    try {
      const saved = await r.rename(c.itemId, name);
      toast(`${c.name} is now called ${saved}.`, 'success');
      onClose();
    } catch (err) { onError(err); } finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={onClose} dismissible={!busy} size="sm" initialFocus={input} className="rw-rename"
      title={step === 'edit' ? `Rename ${c.name}` : 'Confirm the new name'}
      footer={step === 'edit' ? (
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="rw-rename-form" className="btn btn-primary" disabled={touched && Boolean(problem)} data-testid="rename-save">Save name</button>
        </>
      ) : (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setStep('edit')} disabled={busy}>Back</button>
          <button ref={confirmBtn} type="button" className="btn btn-primary" onClick={save} disabled={busy} data-testid="rename-confirm">{busy ? 'Saving…' : `Rename to ${name}`}</button>
        </>
      )}>
      <div className="rw-rename-preview">
        <CompanionArt species={def.species} stage={c.stage} accessory={c.accessory} size={96} still />
        <Nameplate name={problem ? c.name : name} form={form} testid="rename-preview-name" />
      </div>
      {step === 'edit' ? (
        <form id="rw-rename-form" onSubmit={review} noValidate>
          <NameField value={raw} onChange={v => { setRaw(v); setTouched(true); }} problem={problem} showProblem={touched} placeholder={c.name} inputRef={input} testid="rename-input" />
        </form>
      ) : (
        <div className="rw-rename-confirm" data-testid="rename-confirm-step">
          <p>Rename <b>{c.name}</b> to <b>{name}</b>?</p>
          <ul>
            <li>“{c.name}” is kept in its name history.</li>
            <li>Its adoption date, care history, experience and evolution stay exactly the same.</li>
            <li>Renaming is free.</li>
          </ul>
        </div>
      )}
    </Modal>
  );
}

// ─── Sanctuary ────────────────────────────────────────────────────────────────

type Busy = '' | 'feed' | CareKind | 'evolve' | 'acc' | 'show' | `buy-${string}`;

function Sanctuary({ id }: { id: string }) {
  const r = useRewards();
  const now = useNow();
  const toast = useToast();
  const onError = useErrors();
  const def = COMPANION_BY_ID.get(id)!;
  const c = companionOf(r.owned[`companion_${id}`], r.eco);
  const m = metersNow(c, r.eco, now);
  const evo = evolutionProgress(c, r.eco);
  const mine = ownedCompanions(r.owned);
  const displayed = r.showcase.companionId === id;
  const [view, setView] = useState(c.stage);
  const [busy, setBusy] = useState<Busy>('');
  const [anim, setAnim] = useState<{ id: string; key: number } | null>(null);
  const [effect, setEffect] = useState<{ kind: 'eat' | 'drink' | 'xp'; text: string; key: number } | null>(null);
  const [foodOpen, setFoodOpen] = useState(false);
  const [evolving, setEvolving] = useState<{ from: number; to: number } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => setView(c.stage), [c.stage, id]);
  useEffect(() => () => timers.current.forEach(t => window.clearTimeout(t)), []);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };

  const play = (a: string, ms = 2600) => { const key = Date.now(); setAnim({ id: a, key }); later(() => setAnim(cur => (cur?.key === key ? null : cur)), ms); };
  const pop = (kind: 'eat' | 'drink' | 'xp', text: string) => { const key = Date.now(); setEffect({ kind, text, key }); later(() => setEffect(cur => (cur?.key === key ? null : cur)), 1900); };

  const care = async (kind: CareKind) => {
    setBusy(kind);
    try {
      await r.careFor(id, kind);
      const e = r.eco.care[kind];
      if (kind === 'water') pop('drink', `+${e.xp} XP · hydration up`);
      else { play(kind === 'play' ? 'spin' : 'hop', 2000); pop('xp', `+${e.xp} XP · happier`); }
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const feed = async (foodId: string) => {
    setBusy('feed');
    try {
      await r.feed(id, foodId);
      pop('eat', `${FOOD_BY_ID.get(foodId)?.emoji ?? ''} +${r.eco.food[foodId]?.xp ?? 0} XP`);
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const buyFood = async (foodId: string, qty: number) => {
    setBusy(`buy-${foodId}`);
    try { await r.buyFood(foodId, qty); toast(`Bought ${qty} ${FOOD_BY_ID.get(foodId)?.name}.`, 'success'); } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const evolve = async () => {
    setBusy('evolve');
    const from = c.stage;
    try {
      const to = await r.evolve(id);
      setEvolving({ from, to });
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const accessory = async (a: string | null) => {
    setBusy('acc');
    try {
      await r.setAccessory(id, a);
      toast(a ? `${c.name} is wearing the ${ACCESSORY_BY_ID.get(a)?.name}.` : 'Accessory taken off.', 'success');
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const show = async (on: boolean, form = view) => {
    setBusy('show');
    try {
      await r.setShowcase({ frameId: r.showcase.frameId, companionId: on ? id : null, form: on ? form : null });
      toast(on ? `${c.name} (${stageName(def, form)}) is on your profile.` : `${c.name} is no longer on your profile.`, 'success');
    } catch (err) { onError(err); } finally { setBusy(''); }
  };

  const viewing = Math.min(view, STAGE_COUNT);
  const isPreview = viewing > c.stage;
  const theme = STAGE_THEMES[viewing - 1];
  const careKinds: { kind: CareKind; label: string; icon: JSX.Element }[] = [
    { kind: 'water', label: 'Water', icon: <Droplets size={16} aria-hidden="true" /> },
    { kind: 'play', label: 'Play', icon: <Gamepad2 size={16} aria-hidden="true" /> },
    { kind: 'pet', label: 'Pet', icon: <Hand size={16} aria-hidden="true" /> },
  ];
  const achievements = earnedAchievements(c);

  return (
    <>
      {mine.length > 1 && (
        <div className="chip-row rw-switch" role="group" aria-label="Your companions">
          {mine.map(o => {
            const d = COMPANION_BY_ID.get(o.itemId);
            return d ? <a key={o.key} className={cx('btn btn-sm', o.itemId === id ? 'btn-primary' : 'btn-ghost')} href={`#/friends/wallet/companions/${o.itemId}`}>{companionName(o)}</a> : null;
          })}
        </div>
      )}

      <section className={cx('rw-sanctuary', `theme-${theme.key}`)} aria-label={`${c.name}’s Sanctuary`} data-testid="sanctuary">
        <div className="rw-sanct-stage">
          <small className="rw-eyebrow">COMPANION SANCTUARY {r.mode === 'demo' && <DemoBadge />}</small>
          {isPreview && <span className="rw-stage-badge future" data-testid="sanctuary-preview">Preview of a future form</span>}
          <div className="rw-sanct-art">
            <CompanionArt
              key={anim?.key ?? 'still'}
              species={def.species} stage={viewing} size={260} accessory={isPreview ? null : c.accessory}
              anim={anim?.id} eating={effect?.kind === 'eat'} drinking={effect?.kind === 'drink'} dim={isPreview}
              label={`${c.name}, ${stageName(def, viewing)}`}
            />
            {effect && <span key={effect.key} className={cx('rw-pop', effect.kind)} aria-live="polite">{effect.text}</span>}
          </div>
          <div className="rw-name-row">
            <h2 className="rw-nameplate"><b data-testid="sanctuary-name">{c.name}</b></h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming(true)} disabled={busy !== ''} data-testid="rename"><Pencil size={14} aria-hidden="true" /> Rename</button>
          </div>
          <p className="rw-sanct-sub"><Pill tone="blue" ><span data-testid="sanctuary-stage">Stage {c.stage} of {STAGE_COUNT}</span></Pill> <b>{stageName(def, c.stage)}</b> <span className="muted">· {def.title}</span></p>
        </div>

        <div className="rw-sanct-side">
          <div className="rw-meters">
            <Meter label="Hunger" value={m.fullness} note={hungerLabel(m.fullness)} tone="food" testid="meter-hunger" />
            <Meter label="Hydration" value={m.hydration} note={thirstLabel(m.hydration)} tone="water" testid="meter-hydration" />
            <Meter label="Happiness" value={m.happiness} note={moodLabel(m.happiness)} tone="happy" testid="meter-happiness" />
            <div className="rw-xp" data-testid="companion-xp"><small>Experience</small><b>{c.xp.toLocaleString()} XP</b><em>Food {c.feedXp} · Water {c.waterXp} · Play &amp; petting {c.careXp}</em></div>
          </div>

          <div className="rw-care-actions" role="group" aria-label="Care">
            <button type="button" className={cx('btn rw-care feed', foodOpen && 'active')} aria-expanded={foodOpen} aria-controls="rw-food-drawer" onClick={() => setFoodOpen(o => !o)} disabled={busy !== ''}>
              <Utensils size={16} aria-hidden="true" /><span>Feed</span>
            </button>
            {careKinds.map(k => {
              const ready = careReadyAt(c, r.eco, k.kind);
              const wait = ready - now;
              return (
                <button key={k.kind} type="button" className={cx('btn rw-care', k.kind)} onClick={() => care(k.kind)} disabled={busy !== '' || wait > 0} data-testid={`care-${k.kind}`}
                  aria-label={wait > 0 ? `${k.label} (ready in ${waitLabel(wait)})` : `${k.label} ${c.name}`}>
                  {k.icon}<span>{k.label}</span>{wait > 0 && <small>{waitLabel(wait)}</small>}
                </button>
              );
            })}
          </div>

          {foodOpen && <FoodDrawer c={def} name={c.name} busy={busy} onFeed={feed} onBuy={buyFood} onClose={() => setFoodOpen(false)} />}

          <EvolutionCard def={def} c={c} evo={evo} busy={busy !== ''} onEvolve={evolve} onPreview={s => setView(s)} />
        </div>
      </section>

      <Panel title="Forms and profile" subtitle="Forms you’ve reached can be shown on your profile. Future forms are previews.">
        <StageTabs c={def} value={viewing} onChange={setView} reached={c.stage} />
        <div className="rw-visibility" data-testid="profile-visibility">
          <Toggle
            checked={displayed} disabled={busy !== ''}
            onChange={on => show(on, on ? (isPreview ? c.stage : viewing) : viewing)}
            label={`Show ${c.name} on my profile`}
            description={displayed
              ? `Visible to members: ${c.name}, ${stageName(def, r.showcase.form ?? 1)}, its stage, adoption date and care. Your Flame Points stay private.`
              : `${c.name} is hidden from your profile.`}
          />
        </div>
        <div className="rw-actions">
          {isPreview ? (
            <span className="muted small">Reach stage {viewing} to use this form.</span>
          ) : displayed && (r.showcase.form ?? 1) === viewing ? (
            <Pill tone="green">On your profile · {stageName(def, viewing)}</Pill>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" disabled={busy !== ''} onClick={() => show(true, viewing)} data-testid="show-on-profile"><Eye size={14} aria-hidden="true" /> Show {stageName(def, viewing)} on my profile</button>
          )}
        </div>
      </Panel>

      <div className="rw-two">
        <Panel title="Accessories" subtitle="Give your companion something to wear. More unlock as it evolves.">
          <ul className="rw-acc-list">
            {ACCESSORIES.map(a => {
              const unlocked = accessoryUnlocked(r.eco, a.id, c.stage);
              const on = c.accessory === a.id;
              return (
                <li key={a.id} className={cx(on && 'on', !unlocked && 'locked')} data-testid={`acc-${a.id}`}>
                  <CompanionArt species={def.species} stage={c.stage} accessory={a.id} size={56} still dim={!unlocked} />
                  <span><b>{a.name}</b><small>{unlocked ? a.description : `Unlocks at stage ${accessoryStage(r.eco, a.id)}`}</small></span>
                  {unlocked
                    ? <button type="button" className={cx('btn btn-sm', on ? 'btn-ghost' : 'btn-primary')} disabled={busy !== ''} onClick={() => accessory(on ? null : a.id)}>{on ? 'Take off' : 'Give'}</button>
                    : <Lock size={15} aria-label="Locked" />}
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel title="Animations" subtitle="Watch what your companion can do. New moves unlock as it evolves.">
          <ul className="rw-anim-list">
            {ANIMATIONS.map(a => {
              const unlocked = c.stage >= a.stage;
              return (
                <li key={a.id}>
                  <button type="button" className={cx('btn btn-sm', anim?.id === a.id ? 'btn-primary' : 'btn-ghost')} disabled={!unlocked} onClick={() => { setView(c.stage); play(a.id); }} data-testid={`anim-${a.id}`}>
                    {unlocked ? <Play size={13} aria-hidden="true" /> : <Lock size={13} aria-hidden="true" />} {a.name}
                  </button>
                  {!unlocked && <small className="muted">Stage {a.stage}</small>}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className="rw-two">
        <Panel title="Statistics">
          <dl className="rw-statlist">
            <div><dt>Adopted</dt><dd data-testid="stat-adopted">{day(c.at)}</dd></div>
            <div><dt>Stage</dt><dd>{c.stage} of {STAGE_COUNT}</dd></div>
            <div><dt>Total experience</dt><dd>{c.xp} XP</dd></div>
            <div><dt>Meals</dt><dd data-testid="stat-feeds">{c.feeds}</dd></div>
            <div><dt>Waterings</dt><dd data-testid="stat-waters">{c.waters}</dd></div>
            <div><dt>Play times</dt><dd>{c.plays}</dd></div>
            <div><dt>Pets</dt><dd>{c.pets}</dd></div>
            <div><dt>Days cared for</dt><dd>{c.careDays}</dd></div>
            <div className="wide"><dt>Previous names</dt><dd data-testid="previous-names">{c.previousNames.length ? c.previousNames.slice().reverse().join(' · ') : 'None yet'}</dd></div>
            {c.lastRenamedAt && <div className="wide"><dt>Last renamed</dt><dd>{day(c.lastRenamedAt)}</dd></div>}
          </dl>
        </Panel>
        <Panel title={<><Award size={16} aria-hidden="true" /> Achievements</>}>
          <ul className="rw-achievements">
            {ACHIEVEMENTS.map(a => (
              <li key={a.id} className={cx(achievements.includes(a.id) && 'got')}>
                <Star size={16} aria-hidden="true" />
                <span><b>{a.name}</b><small>{a.description}</small></span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <CareHistory def={def} c={c} entries={r.care.filter(e => e.companionId === id)} />

      <p className="rw-fine">Care is never punishing: {c.name} can’t get sick, run away or be lost, and missed days never undo progress. Meters drift slowly and recover with normal care.</p>

      <RenameDialog def={def} c={c} open={renaming} onClose={() => setRenaming(false)} />

      {evolving && <EvolutionOverlay def={def} name={c.name} from={evolving.from} to={evolving.to} accessory={c.accessory} onDone={() => setEvolving(null)} />}
    </>
  );
}

function Meter({ label, value, note, tone, testid }: { label: string; value: number; note: string; tone: string; testid: string }) {
  return (
    <div className={cx('rw-meter-row', tone)} data-testid={testid}>
      <div className="rw-bar-label"><span>{label}</span><span>{note} · {value}%</span></div>
      <div className={cx('rw-meter', tone)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><span style={{ width: `${value}%` }} /></div>
    </div>
  );
}

function EvolutionCard({ def, c, evo, busy, onEvolve, onPreview }: { def: CompanionDef; c: Companion; evo: ReturnType<typeof evolutionProgress>; busy: boolean; onEvolve: () => void; onPreview: (s: number) => void }) {
  if (evo.next === null) {
    return (
      <div className="rw-evo-card done" data-testid="evolution-card">
        <Sparkles size={18} aria-hidden="true" />
        <div><b>Final legendary form reached</b><small>{c.name} is a {stageName(def, STAGE_COUNT)}. Keep caring for them; every form stays available.</small></div>
      </div>
    );
  }
  return (
    <div className={cx('rw-evo-card', evo.ready && 'ready')} data-testid="evolution-card">
      <button type="button" className="rw-evo-next" onClick={() => onPreview(evo.next!)} aria-label={`Preview stage ${evo.next}: ${stageName(def, evo.next)}`}>
        <CompanionArt species={def.species} stage={evo.next} size={64} still dim />
      </button>
      <div className="rw-evo-body">
        <b>Next: {stageName(def, evo.next)}</b>
        <div className="rw-meter evo" role="progressbar" aria-label="Evolution progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(evo.progress * 100)}><span style={{ width: `${evo.progress * 100}%` }} /></div>
        <ul className="rw-evo-reqs">
          {evo.items.map(i => (
            <li key={i.key} className={cx(i.have >= i.need && 'met')}>
              <span>{i.label}</span><span>{Math.min(i.have, i.need)} / {i.need}{i.key === 'careDays' ? '' : ' XP'}</span>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-primary" disabled={!evo.ready || busy} onClick={onEvolve} data-testid="evolve">
          <Sparkles size={15} aria-hidden="true" /> {evo.ready ? `Evolve into ${stageName(def, evo.next)}` : 'Keep caring to evolve'}
        </button>
        {!c.feeds && !c.waters && <small className="muted">Feed, water and play with {c.name} to earn experience.</small>}
      </div>
    </div>
  );
}

function FoodDrawer({ c, name, busy, onFeed, onBuy, onClose }: { c: CompanionDef; name: string; busy: Busy; onFeed: (food: string) => void; onBuy: (food: string, qty: number) => void; onClose: () => void }) {
  const r = useRewards();
  const flames = useFlames();
  return (
    <div className="rw-drawer" id="rw-food-drawer" role="region" aria-label="Food">
      <div className="rw-drawer-head">
        <b><Utensils size={15} aria-hidden="true" /> Choose food</b>
        <span className="muted small">You have {pts(flames.wallet.balance)}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close food"><X size={15} aria-hidden="true" /></button>
      </div>
      <ul className="rw-foods" aria-label="Food inventory and shop">
        {FOODS.map(f => {
          const have = r.pantry[f.id] ?? 0;
          const price = priceOf(r.eco, 'food', f.id);
          const effect = r.eco.food[f.id];
          if (!effect) return null;
          const b1 = r.blocker('food', f.id, 1);
          const b5 = r.blocker('food', f.id, 5);
          return (
            <li key={f.id} className={cx('rw-food', c.favoriteFood === f.id && 'fav')} data-testid={`food-${f.id}`}>
              <span className="rw-food-emoji" aria-hidden="true">{f.emoji}</span>
              <span className="rw-food-main">
                <b>{f.name} {c.favoriteFood === f.id && <Pill tone="green">Favourite</Pill>}</b>
                <small>+{effect.xp} XP · +{effect.fullness ?? 0} fullness · +{effect.happiness} happiness</small>
              </span>
              <span className="rw-food-have" data-testid={`have-${f.id}`}>×{have}</span>
              <span className="rw-food-actions">
                <button type="button" className="btn btn-primary btn-sm" disabled={have < 1 || busy !== ''} onClick={() => onFeed(f.id)} aria-label={`Feed ${f.name} to ${name}`}><Utensils size={13} aria-hidden="true" /> Feed</button>
                {price > 0 && <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(b1) || busy !== ''} onClick={() => onBuy(f.id, 1)} aria-label={`Buy 1 ${f.name} for ${price} points`}><ShoppingBag size={13} aria-hidden="true" /> 1 · {price}</button>}
                {price > 0 && <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(b5) || busy !== ''} onClick={() => onBuy(f.id, 5)} aria-label={`Buy 5 ${f.name} for ${price * 5} points`}>5 · {price * 5}</button>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="rw-fine">Food is bought with Flame Points and kept in your inventory. Water, play and petting are free.</p>
    </div>
  );
}

type HistTab = 'all' | 'feed' | 'water' | 'play' | 'evolve' | 'rename';

function CareHistory({ def, c, entries }: { def: CompanionDef; c: Companion; entries: CareEntry[] }) {
  const [tab, setTab] = useState<HistTab>('all');
  const [shown, setShown] = useState(12);
  const list = useMemo(() => {
    const all: (CareEntry | { id: string; kind: 'adopt'; at: number; xp: 0 })[] = [...entries, { id: 'adopt', kind: 'adopt', at: c.at, xp: 0 }];
    return all.filter(e => tab === 'all' || (tab === 'play' ? e.kind === 'play' || e.kind === 'pet' : tab === 'evolve' ? e.kind === 'evolve' || e.kind === 'adopt' : e.kind === tab));
  }, [entries, tab, c.at]);
  const title = (e: (typeof list)[number]) => {
    switch (e.kind) {
      case 'feed': return `Fed ${FOOD_BY_ID.get((e as CareEntry).foodId ?? '')?.name ?? 'a meal'}`;
      case 'water': return 'Gave water';
      case 'play': return 'Played together';
      case 'pet': return 'Petted';
      case 'evolve': return `Evolved into ${stageName(def, (e as CareEntry).stage ?? 2)}`;
      case 'rename': return `Renamed from ${(e as CareEntry).from || 'its old name'} to ${(e as CareEntry).to || c.name}`;
      default: return `Adopted as a ${def.stages[0].name}`;
    }
  };
  const icon = (k: string) => (k === 'feed' ? <Utensils size={16} /> : k === 'water' ? <Droplets size={16} /> : k === 'play' ? <Gamepad2 size={16} /> : k === 'pet' ? <Hand size={16} /> : k === 'rename' ? <Pencil size={16} /> : <Sparkles size={16} />);
  return (
    <Panel title={<><History size={16} aria-hidden="true" /> Companion history</>} action={
      <Segmented<HistTab> size="sm" label="Companion history" value={tab} onChange={v => { setTab(v); setShown(12); }} options={[
        { value: 'all', label: 'All' },
        { value: 'feed', label: 'Feeding' },
        { value: 'water', label: 'Watering' },
        { value: 'play', label: 'Play' },
        { value: 'evolve', label: 'Evolution' },
        { value: 'rename', label: 'Names' },
      ]} />
    }>
      {list.length ? (
        <>
          <ul className="fz-ledger rw-history" aria-label={`${c.name}’s history`} data-testid="care-history">
            {list.slice(0, shown).map(e => (
              <li key={e.id} className={`k-${e.kind}`}>
                <span className="rw-hist-icon" aria-hidden="true">{icon(e.kind)}</span>
                <span className="fz-tx-main"><b>{title(e)}</b><small>{when(e.at)}</small></span>
                {e.xp > 0 ? <span className="fz-amount">+{e.xp} XP</span> : e.kind === 'evolve' ? <Pill tone="green">Stage {(e as CareEntry).stage}</Pill> : null}
              </li>
            ))}
          </ul>
          {list.length > shown && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShown(n => n + 12)}>Show more</button>}
        </>
      ) : <EmptyState compact icon={<History size={22} />} title="Nothing here yet" body={`Care for ${c.name} and it will show up here.`} />}
    </Panel>
  );
}

// ─── Evolution animation ──────────────────────────────────────────────────────

function EvolutionOverlay({ def, name, from, to, accessory, onDone }: { def: CompanionDef; name: string; from: number; to: number; accessory: string | null; onDone: () => void }) {
  const reduced = typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduced');
  const [phase, setPhase] = useState<'charge' | 'flash' | 'reveal'>(reduced ? 'reveal' : 'charge');
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (reduced) return;
    const t1 = window.setTimeout(() => setPhase('flash'), 1600);
    const t2 = window.setTimeout(() => setPhase('reveal'), 2100);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [reduced]);
  useEffect(() => { if (phase === 'reveal') btn.current?.focus(); }, [phase]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && phase === 'reveal') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, onDone]);
  return (
    <div className={cx('rw-evolve', `phase-${phase}`, `theme-${STAGE_THEMES[to - 1].key}`)} role="dialog" aria-modal="true" aria-label={`${name} is evolving`} data-testid="evolve-overlay" data-phase={phase}>
      <div className="rw-evolve-rays" aria-hidden="true" />
      <div className="rw-evolve-ring" aria-hidden="true" />
      <div className="rw-evolve-art">
        {phase === 'reveal'
          ? <CompanionArt species={def.species} stage={to} accessory={accessory} size={280} anim="roar" label={`${name}, ${stageName(def, to)}`} />
          : <CompanionArt species={def.species} stage={from} accessory={accessory} size={240} className="rw-evolve-old" />}
      </div>
      <div className="rw-evolve-text" aria-live="assertive">
        {phase === 'reveal' ? (
          <>
            <small className="rw-eyebrow">EVOLUTION COMPLETE · STAGE {to}</small>
            <h2>{name} evolved into {stageName(def, to)}!</h2>
            <p>New power: {def.stages[to - 1].ability}. All experience and history are kept{to === STAGE_COUNT ? '. This is the final legendary form.' : '.'}</p>
            <button ref={btn} type="button" className="btn btn-primary" onClick={onDone}>Continue</button>
          </>
        ) : <h2>{name} is evolving…</h2>}
      </div>
    </div>
  );
}

// ─── Showcase on profiles ─────────────────────────────────────────────────────

/**
 * A member's displayed companion on their profile: its name, kind, stage, artwork, adoption date
 * and care summary. Visible to signed-in members; nothing from the wallet. Shown only while the
 * owner keeps "Show on my profile" on.
 */
export function CompanionShowcase({ uid, isMe }: { uid: string; isMe: boolean }) {
  const s = useShowcase(uid);
  const r = useRewards();
  const c = s?.companionId ? COMPANION_BY_ID.get(s.companionId) : undefined;
  if (!c || !s) {
    if (!isMe) return null;
    const mine = r.activeCompanionId ? r.owned[`companion_${r.activeCompanionId}`] : undefined;
    return (
      <Panel title={<><PawPrint size={16} aria-hidden="true" /> Legendary Companion</>}>
        {mine ? (
          <EmptyState compact icon={<PawPrint size={22} />} title={`${companionName(mine)} is hidden from your profile`} body="Only you can see this note. Turn on “Show on my profile” in the Sanctuary to let members see your companion."
            action={<button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/friends/wallet/companions')}>Open the Sanctuary</button>} />
        ) : (
          <EmptyState compact icon={<PawPrint size={22} />} title="No companion on your profile yet" body="Adopt a Legendary Companion with Flame Points, name it, raise it and show it off here."
            action={<button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/friends/wallet/companions')}>Visit companions</button>} />
        )}
      </Panel>
    );
  }
  const form = Math.min(STAGE_COUNT, Math.max(1, s.form ?? 1));
  const st = c.stages[form - 1];
  const info = s.stats;
  // Names are checked again before display; showcases from before names existed use the catalog name.
  const name = safeName(info?.name) ?? c.name;
  const stage = Math.min(STAGE_COUNT, Math.max(form, info?.stage ?? form));
  return (
    <section className="rw-showcase glass" aria-label={`${name}, ${isMe ? 'your' : 'their'} Legendary Companion`} data-testid="companion-showcase">
      <CompanionArt species={c.species} stage={form} accessory={s.accessory} size={132} label={`${name}, ${st.name}`} />
      <div className="rw-showcase-info">
        <small className="rw-eyebrow">LEGENDARY COMPANION</small>
        <h3 className="rw-nameplate"><b data-testid="showcase-name">{name}</b></h3>
        <p className="rw-showcase-kind" data-testid="showcase-kind">{c.title} · {st.name}</p>
        <div className="chip-row">
          <Pill tone="blue"><span data-testid="showcase-stage">Stage {stage} of {STAGE_COUNT}</span></Pill>
          {form < stage && <Pill tone="muted">Showing its {st.name} form</Pill>}
          <Pill tone="muted"><Wand2 size={11} aria-hidden="true" /> {st.ability}</Pill>
          {s.accessory && <Pill tone="green">{ACCESSORY_BY_ID.get(s.accessory)?.name}</Pill>}
        </div>
        {info && (
          <dl className="rw-showcase-stats">
            {info.adoptedAt > 0 && <div><dt>Adopted</dt><dd data-testid="showcase-adopted">{day(info.adoptedAt)}</dd></div>}
            <div><dt>Experience</dt><dd data-testid="showcase-xp">{info.xp.toLocaleString()} XP</dd></div>
            <div><dt>Days cared for</dt><dd>{info.careDays}</dd></div>
            <div><dt>Meals</dt><dd>{info.feeds}</dd></div>
            <div><dt>Waterings</dt><dd>{info.waters}</dd></div>
          </dl>
        )}
        {isMe && <a className="btn btn-ghost btn-sm" href={`#/friends/wallet/companions/${c.id}`}>Visit Sanctuary</a>}
      </div>
    </section>
  );
}

/** Small companion chip for the user sheet. */
export function CompanionChip({ uid }: { uid: string }) {
  const s = useShowcase(uid);
  const c = s?.companionId ? COMPANION_BY_ID.get(s.companionId) : undefined;
  if (!c || !s) return null;
  const form = Math.min(STAGE_COUNT, Math.max(1, s.form ?? 1));
  const name = safeName(s.stats?.name) ?? c.name;
  return (
    <span className="rw-chip" title={`${name}, ${c.title} · ${c.stages[form - 1].name}`}>
      <CompanionArt species={c.species} stage={form} accessory={s.accessory} size={26} still />
      {name} · {c.stages[form - 1].name}
    </span>
  );
}
