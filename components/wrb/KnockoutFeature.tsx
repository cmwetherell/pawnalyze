import { SplitBar } from '@/components/ui/SplitBar';
import { Swatch } from '@/components/ui/Swatch';
import { formatPct } from '@/lib/format';
import { seriesTone } from '@/lib/theme/tones';
import { WHOLE_STAGE, WRB_EVENTS, familyName, printName } from '@/lib/wrb/config';
import { currentStage } from '@/lib/wrb/knockout';
import { WRB_PHOTOS } from '@/lib/wrb/photos';
import { lastCompleteRound, latestOdds, seqLabel } from '@/lib/wrb/progress';
import type { WrbData } from '@/lib/wrb/queries';
import { knockoutMatches, standings } from '@/lib/wrb/standings';
import { N_SIMS } from '@/lib/wrb/sync';
import type { WrbEvent } from '@/lib/wrb/types';
import { KnockoutStage, type StageDuel, type StageSide } from './KnockoutStage';
import { WrbPhotoLine } from './WrbPhotoCredits';

const ORDINAL = ['1st', '2nd', '3rd', '4th'];

export interface KnockoutView { stage: 'semi' | 'final'; duels: StageDuel[]; ids: number[]; title: { id: number; name: string; value: number }[]; seq: number }

/** The matches to show, with the faces and chances; null before the Swiss is over, or when a player has no photo. */
export function knockoutView(event: WrbEvent, { players, rounds, games, odds }: WrbData): KnockoutView | null {
  const byId = new Map(players.map(p => [p.fideId, p]));
  const done = lastCompleteRound(rounds, games);
  const table = standings(players, games, done);
  const now = currentStage(knockoutMatches(games), table, done === WRB_EVENTS[event].rounds);
  const { seq, odds: latest } = latestOdds(odds);
  if (!now || seq === null) return null;
  const chance = new Map(latest.map(o => [o.fideId, now.stage === 'semi' ? o.pFinal : o.pTitle]));
  const side = (id: number): StageSide | null => {
    const p = byId.get(id);
    const photo = WRB_PHOTOS[id];
    const rank = table.find(s => s.fideId === id)?.rank ?? 0;
    return p && photo ? {
      fideId: id, name: printName(p.name, p.fed), short: familyName(p.name), role: ORDINAL[rank - 1] ? `${ORDINAL[rank - 1]} in the Swiss` : 'Finalist', rating: p.rating, flag: p.fed,
      portrait: { src: photo.src, alt: photo.alt },
    } : null;
  };
  const duels = now.pairs.flatMap(([a, b]): StageDuel[] => {
    const [x, y] = [side(a), side(b)];
    const [pa, pb] = [chance.get(a) ?? 0, chance.get(b) ?? 0];
    return x && y ? [{ sides: [x, y], p1: pa + pb > 0 ? pa / (pa + pb) : null }] : [];
  });
  if (duels.length !== now.pairs.length) return null;
  const title = latest.filter(o => o.pTitle > 0).slice(0, 4).map(o => ({ id: o.fideId, name: familyName(byId.get(o.fideId)?.name ?? ''), value: o.pTitle }));
  return { stage: now.stage, duels, ids: now.pairs.flat(), title, seq };
}

interface KnockoutFeatureProps { event: WrbEvent; data: WrbData; view: KnockoutView; size: 'hero' | 'feature'; refresh?: boolean }

/** The semifinals face to face, then the final. */
export function KnockoutFeature({ event, data, view, size, refresh }: KnockoutFeatureProps) {
  const { stage, duels, title, seq, ids } = view;
  const round = data.rounds.find(r => r.stage === stage && r.number === WHOLE_STAGE);
  return (
    <>
      {stage === 'semi' && title.length > 1 && (
        <div className="mb-10 md:mb-12">
          <p className="mb-2 type-small text-ink-2">Chance to win the title</p>
          <SplitBar height={32} labels="inside" ariaLabel={`Chance to win the title: ${title.map(t => `${t.name} ${formatPct(t.value, 0)}`).join(', ')}`} segments={title.map((t, i) => ({ key: String(t.id), value: t.value, tone: seriesTone(i), label: t.name }))} />
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 type-small text-ink">
            {title.map((t, i) => <li key={t.id} className="inline-flex items-center gap-2"><Swatch tone={seriesTone(i)} />{t.name} <span className="text-ink-2 tnum">{formatPct(t.value, 0)}</span></li>)}
          </ul>
        </div>
      )}
      <KnockoutStage
        key={stage} event={event} stage={stage} duels={duels} size={size} refresh={refresh} roundId={round?.roundId ?? null}
        games={data.games.filter(g => g.stage === stage).map(({ gameId, number, whiteId, blackId, result }) => ({ gameId, number, whiteId, blackId, result }))}
        oddsNote={`${seqLabel(seq)}, ${N_SIMS.toLocaleString('en-US')} simulations.`} credit={<WrbPhotoLine ids={ids} />}
      />
    </>
  );
}
