import { formatLine } from '@/components/events/EventPage';
import { Section } from '@/components/layout/Section';
import { Flag } from '@/components/ui/Flag';
import { Meter } from '@/components/ui/Meter';
import { Row, Rows } from '@/components/ui/Rows';
import { Tag } from '@/components/ui/Tag';
import { TextLink } from '@/components/ui/TextLink';
import { unitOf } from '@/lib/events/progress';
import { eventHref as eliteHref, getEvents } from '@/lib/events/queries';
import { formatPct } from '@/lib/format';
import { BLITZ, OLYMPIADS, OWN_PAGES, WCC } from '@/lib/home/queries';
import { N_ROUNDS, OLYMPIAD_EVENTS, eventHref } from '@/lib/olympiad/config';
import { getOlympiadResult } from '@/lib/olympiad/result';
import type { OlympiadEvent } from '@/lib/olympiad/types';
import { raceHistory } from '@/lib/raceHistory';
import { getBaseSimulationData } from '@/lib/simulations';
import type { Tournament } from '@/lib/tournaments';
import { printName } from '@/lib/wrb/config';
import { getWccHistory } from '@/lib/wcc/queries';
import { champion } from '@/lib/wrb/progress';
import { getWrbData } from '@/lib/wrb/queries';

interface ResultRowProps { href: string; flag?: string; name: string; event: string; status?: string; description?: string; format: string; chance: number | null; unit?: 'round' | 'game' }

function ResultRow({ href, flag, name, event, status, description, format, chance, unit = 'round' }: ResultRowProps) {
  return (
    <Row
      href={href}
      lead={flag && <Flag code={flag} size="xl" decorative />}
      title={name}
      meta={
        <>
          {status && <><Tag tone="live" className="mb-1">{status}</Tag><br /></>}
          <span className="block font-medium text-ink xl:inline">{event}<span className="hidden xl:inline">.</span></span> {format}
          {/* Where it would run to three lines and more, the row is about its number. The index and the event's page say it too. */}
          {description && <span className="mt-0.5 hidden type-label text-ink-3 xl:block">{description}</span>}
        </>
      }
      value={chance !== null ? formatPct(chance) : undefined}
      figure={chance !== null ? <span className="block"><Meter value={chance} ruled /><span className="mt-2 block type-label text-ink-3">Chance before {unit} 1</span></span> : undefined}
    />
  );
}

async function OlympiadRow({ event }: { event: OlympiadEvent }) {
  const cfg = OLYMPIAD_EVENTS[event];
  const r = await getOlympiadResult(event);
  return (
    <ResultRow
      href={eventHref(event)} flag={r.leader?.fedCode} name={r.leader?.name ?? cfg.shortTitle} event={cfg.shortTitle} description={cfg.description}
      status={r.state === 'live' ? `Leads after round ${r.round} of ${N_ROUNDS}` : undefined}
      format={`${cfg.format}, ${r.nTeams} teams`} chance={r.chance}
    />
  );
}

/** The stored forecast before round 1, where there is one. */
async function chanceBefore(id: string, e: Tournament): Promise<number | null> {
  if (id === BLITZ) {
    const { games, odds } = await getWrbData('blitz-open');
    const winner = champion(games);
    return odds.find(o => o.seq === 0 && o.fideId === winner)?.pTitle ?? null;
  }
  if (id === WCC) {
    // Stored as the chance of the first player; the second one won.
    const start = (await getWccHistory()).find(h => h.afterGame === 0);
    return start ? 1 - start.pWin1 : null;
  }
  if (e.before !== undefined) return e.before;
  return e.table && e.winner.key ? raceHistory(await getBaseSimulationData(e.table)).odds.get(e.winner.key)?.[0] ?? null : null;
}

async function OwnRow({ id, event: e }: { id: string; event: Tournament }) {
  return <ResultRow href={e.href} flag={e.winner.flag} name={e.winner.name} event={e.name} description={e.description} format={e.format} chance={await chanceBefore(id, e)} unit={id === WCC ? 'game' : 'round'} />;
}

async function EliteRow({ slug }: { slug: string }) {
  const e = (await getEvents()).find(x => x.slug === slug);
  if (!e?.first) return null;
  return (
    <ResultRow
      href={eliteHref(slug)} flag={e.first.fed} name={printName(e.first.name, e.first.fed)} event={e.name} format={formatLine(e, e.players)} chance={e.before} unit={unitOf(e.kind)}
      description={e.location ? `Played in ${e.location}.` : undefined}
    />
  );
}

/** The newest finished events; `lib/home/pick.ts` says which. */
export function RecentResults({ ids }: { ids: string[] }) {
  return (
    <Section title="Recent results" finding="Each winner’s chance before round 1." actions={<TextLink standalone href="/simulations">See every simulation</TextLink>}>
      <Rows label="Recent results">
        {ids.map(id => (
          id in OWN_PAGES ? <OwnRow key={id} id={id} event={OWN_PAGES[id]} />
            : id in OLYMPIADS ? <OlympiadRow key={id} event={OLYMPIADS[id as keyof typeof OLYMPIADS]} />
              : <EliteRow key={id} slug={id} />
        ))}
      </Rows>
    </Section>
  );
}
