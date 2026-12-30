import { HeroEnter } from '@/components/layout/HeroEnter';
import { Section } from '@/components/layout/Section';
import { Button } from '@/components/ui/Button';
import { Heading } from '@/components/ui/Heading';
import { HeadingLink } from '@/components/ui/HeadingLink';
import { LiveDot } from '@/components/ui/LiveDot';
import { LocalTime } from '@/components/ui/LocalTime';
import { VENUE, WRB_EVENTS, printName, roundLabel } from '@/lib/wrb/config';
import { champion, lastCompleteRound, latestOdds, seqLabel } from '@/lib/wrb/progress';
import { getWrbData } from '@/lib/wrb/queries';
import { knockoutMatches, standings } from '@/lib/wrb/standings';
import { N_SIMS } from '@/lib/wrb/sync';
import { ContendersRow, contenderIds } from './ContendersRow';
import { KnockoutFeature, knockoutView } from './KnockoutFeature';

const EVENT = 'blitz-open';

/** The open blitz championship on the home page: the four favorites and their chances, then the final four. */
export async function BlitzFeature() {
  const cfg = WRB_EVENTS[EVENT];
  const data = await getWrbData(EVENT);
  const { players, rounds, games, odds } = data;
  const duels = knockoutView(EVENT, data);
  const byId = new Map(players.map(p => [p.fideId, p]));
  const winnerId = champion(games);
  const winner = winnerId === null ? undefined : byId.get(winnerId);
  const { seq, odds: now } = latestOdds(odds);
  const ids = contenderIds(now, knockoutMatches(games), winnerId);
  const table = standings(players, games, lastCompleteRound(rounds, games));

  const live = rounds.find(r => r.status === 'live');
  const next = rounds.filter(r => r.status === 'scheduled' && r.startsAt).sort((a, b) => Date.parse(a.startsAt as string) - Date.parse(b.startsAt as string))[0];
  const status = winner ? `${printName(winner.name, winner.fed)} is world champion`
    : live ? <LiveDot label={`${roundLabel(live.stage, live.number)} is live`} />
      : next ? <>{roundLabel(next.stage, next.number)}: <LocalTime iso={next.startsAt as string} /></> : null;

  return (
    <Section layout="plain" rule={false} label={cfg.title}>
      <HeroEnter>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-line pt-4">
          <HeadingLink href={cfg.href}><Heading level={2} style="h3">{cfg.title}, {VENUE}</Heading></HeadingLink>
          {status && <div className="type-small text-ink-2">{status}</div>}
        </div>
        {duels ? <KnockoutFeature event={EVENT} data={data} view={duels} size="feature" refresh={!winner} /> : ids.length > 0 && <ContendersRow event={EVENT} ids={ids} odds={now} table={table} byId={byId} winnerId={winnerId} />}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
          {!winner && !duels && seq !== null && <p className="type-small text-ink-3">Title chances from {N_SIMS.toLocaleString('en-US')} simulations. {seqLabel(seq)}.</p>}
          <div className="flex flex-wrap gap-3 max-sm:w-full [&>*]:grow sm:[&>*]:grow-0">
            {winner ? <Button variant="primary" href={cfg.href}>See how it ended</Button> : (
              <>
                <Button variant="primary" live={Boolean(live)} href={cfg.href}>{live ? 'Watch the boards live' : 'Follow the blitz'}</Button>
                <Button href={`${cfg.href}#odds`}>See all the odds</Button>
              </>
            )}
          </div>
        </div>
      </HeroEnter>
    </Section>
  );
}
