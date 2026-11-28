// Levels are the game's own content: which river asset to load and what
// course to paddle on it. They live in public/levels/levels.json, outside the
// river assets, because a slalom course is game design and not geography.

import { parseCourse, type Course, type CourseJson } from '../river/course';
import { loadRiverFromUrl } from '../river/loadRiver';
import { RiverAssetError } from '../river/reader';
import type { River } from '../river/types';

export interface LevelInfo {
  id: string;
  name: string;
  description: string;
  /** Absolute URL of the river asset's manifest. */
  riverUrl: string;
  /** The level's own course; without one, the asset's suggested course is used. */
  course?: CourseJson;
}

export interface LoadedLevel {
  name: string;
  river: River;
  course: Course;
}

export async function loadLevelList(url = 'levels/levels.json'): Promise<LevelInfo[]> {
  const absolute = new URL(url, document.baseURI);
  const res = await fetch(absolute);
  if (!res.ok) throw new Error(`could not fetch ${absolute}: HTTP ${res.status}`);
  const json = (await res.json()) as {
    levels?: { id: string; name?: string; description?: string; river: string; course?: CourseJson }[];
  };
  if (!Array.isArray(json.levels)) throw new Error(`${url}: expected a "levels" array`);
  return json.levels.map((l) => ({
    id: l.id,
    name: l.name ?? l.id,
    description: l.description ?? '',
    // River paths are relative to the level file.
    riverUrl: new URL(l.river, absolute).toString(),
    course: l.course,
  }));
}

export async function loadLevel(level: LevelInfo): Promise<LoadedLevel> {
  const river = await loadRiverFromUrl(level.riverUrl);
  const course = level.course ? parseCourse(level.course, `level "${level.id}" course`) : river.course;
  if (!course) throw new RiverAssetError(`level "${level.id}" has no course and neither has its river asset`);
  return { name: level.name, river, course };
}

/** A bare river asset, paddled on the course it suggests. */
export async function loadBareRiver(riverUrl: string): Promise<LoadedLevel> {
  const river = await loadRiverFromUrl(riverUrl);
  if (!river.course) throw new RiverAssetError('this river asset does not come with a course');
  return { name: river.name, river, course: river.course };
}
