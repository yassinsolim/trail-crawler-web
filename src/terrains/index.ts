import { canyon } from './canyon';
import type { Course, CourseId } from './course';
import { dunes } from './dunes';
import { proving } from './proving';

export const COURSES: readonly { id: CourseId; name: string; blurb: string; best: string; build: () => Course }[] = [
  { id: 'canyon', name: 'Red Rock Canyon', blurb: 'Ledges, boulder gardens, diagonal steps', best: 'Crawl it in 4L', build: canyon },
  { id: 'dunes', name: 'Golden Dune Sea', blurb: 'Fast sand, jump crests, an oasis', best: 'Carry speed in 4H', build: dunes },
  { id: 'proving', name: 'Proving Ground', blurb: 'RTI ramp, mogul pits, log bridge, cliff', best: 'Lock the diffs, use the winch', build: proving },
];
