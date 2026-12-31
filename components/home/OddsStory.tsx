import { LineChart, type LineSeries } from '@/components/charts/LineChart';
import { Section } from '@/components/layout/Section';
import { TextLink } from '@/components/ui/TextLink';
import { historyOf, progressOf, unitOf } from '@/lib/events/progress';
import { eventHref, getEvent } from '@/lib/events/queries';
import { LIVE_SEQ } from '@/lib/events/types';
import { formatPct } from '@/lib/format';
import { OWN_PAGES } from '@/lib/home/queries';
import { getPlayerShortName, getPlayerTone } from '@/lib/playerData';
import { raceHistory, tookTheLead, type RaceHistory } from '@/lib/raceHistory';
import { getBaseSimulationData } from '@/lib/simulations';
import { seriesTone, type Tone } from '@/lib/theme/tones';
import { familyName, printName } from '@/lib/wrb/config';

/** A player is named on the chart if the model ever gave them more than this. */
const NAMED_ABOVE = 0.1;
/** The lines of a big field: those who came closest. */
const MAX_LINES = 14;

interface Story {
  title: string; href: string; link: string; unit: 'round' | 'game'; history: RaceHistory;
  /** Key in the history, the full name and the short one. */
  winner: string; name: string; short: string;
  label: (key: string) => string; tone: (key: string, i: number) => Tone;
}

async function storyOf(id: string): Promise<Story | null> {
  const own = OWN_PAGES[id];
  if (own) {
    if (!own.table || !own.winner.key) return null;
    return {
      title: own.name, href: own.href, link: 'Replay the Candidates', unit: 'round', history: raceHistory(await getBaseSimulationData(own.table)),
      winner: own.winner.key, name: own.winner.name, short: own.winner.name.split(' ').at(-1) as string, label: getPlayerShortName, tone: getPlayerTone,
    };
  }
  const data = await getEvent(id);
  if (!data) return null;
  const { record: { config, players }, forecasts } = data;
  const { winner } = progressOf(data.record);
  const byId = new Map(players.map(p => [String(p.fideId), p]));
  const champion = byId.get(String(winner));
  if (!champion) return null;
  const rounds = historyOf(forecasts).filter(f => f.seq !== LIVE_SEQ);
  const chance = rounds.map(f => new Map(f.odds.map(o => [String(o.fideId), o.pTitle])));
  const odds = [...byId.keys()].map((key): [string, number[]] => [key, chance.map(c => c.get(key) ?? 0)]);
  const label = (key: string) => familyName(byId.get(key)?.name ?? '');
  return {
    title: config.name, href: eventHref(config.slug), link: config.kind === 'match' ? 'Replay the match' : 'See every round', unit: unitOf(config.kind),
    history: { rounds: rounds.map(f => (f.seq === 0 ? 'Pre' : String(f.seq))), odds: new Map(odds.sort((a, b) => b[1][0] - a[1][0])), sims: rounds.map(f => f.sims) },
    winner: String(winner), name: printName(champion.name, champion.fed), short: label(String(winner)), label, tone: (key, i) => (key === String(winner) ? 'series-1' : seriesTone(i % 8)),
  };
}

/** How the odds of the last finished event moved, round by round. */
export async function OddsStory({ id }: { id: string }) {
  const story = await storyOf(id);
  const line = story?.history.odds.get(story.winner);
  if (!story || !line) return null;
  const { title, href, link, unit, history, winner, name, short, label, tone } = story;

  const lead = tookTheLead(history, winner);
  const start = formatPct(line[0]);
  const peakOf = (key: string) => Math.max(...history.odds.get(key)!);
  const closest = new Set([...history.odds.keys()].sort((a, b) => Number(b === winner) - Number(a === winner) || peakOf(b) - peakOf(a)).slice(0, MAX_LINES));
  const players = [...history.odds.keys()].filter(key => closest.has(key));
  const series = players.map((key, i): LineSeries => {
    const values = history.odds.get(key)!;
    const peak = peakOf(key);
    return {
      id: key, label: label(key), values: values.map(v => v * 100), tone: tone(key, i),
      emphasis: key === winner ? 'strong' : 'context',
      labelAt: key === winner ? 'end' : peak > NAMED_ABOVE ? values.indexOf(peak) : 'none',
    };
  });
  const after = (r: string) => (r === 'Pre' ? `Before ${unit} 1` : `After ${unit} ${r}`);

  return (
    <Section
      title={title}
      finding={<>{name} won from a starting chance of {start}.{lead && ` ${short} took the lead for good after ${unit} ${lead.round}.`}</>}
      actions={<TextLink standalone href={href}>{link}</TextLink>}
    >
      <LineChart
        caption={`Chance to win the ${unit === 'game' ? 'match' : 'tournament'} after each ${unit}`}
        ariaLabel={`${name} rose from ${start} before ${unit} 1 to ${formatPct(line[line.length - 1])} after ${unit} ${history.rounds[history.rounds.length - 1]}`}
        series={series}
        x={{ labels: history.rounds, titles: history.rounds.map(after), every: { desktop: 1, phone: 3 } }}
        y={{ min: 0, max: 100, ticks: [0, 25, 50, 75, 100], format: 'percent0' }}
        table={{ columns: [unit === 'game' ? 'Game' : 'Round', ...players.map(label)], rows: history.rounds.map((r, i) => [r, ...players.map(p => formatPct(history.odds.get(p)![i]))]) }}
      />
    </Section>
  );
}
