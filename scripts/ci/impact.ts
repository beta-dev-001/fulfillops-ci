export const groups = ['core', 'api', 'worker', 'dashboard', 'smoke'] as const;
export type Group = typeof groups[number];
export type Plan = Record<Group, boolean>;

export function select(paths: string[]): Plan {
  const plan: Plan = {core: false, api: false, worker: false,
    dashboard: false, smoke: false};
  const enable = (...names: Group[]) => names.forEach(name => {
    plan[name] = true;
  });

  for (const path of paths) {
    if (path === 'README.md' || /^docs\/.*\.md$/.test(path)) continue;
    if (path.startsWith('apps/api/')) enable('api', 'smoke');
    else if (path.startsWith('apps/worker/')) enable('worker', 'smoke');
    else if (path.startsWith('apps/dashboard/')) enable('dashboard', 'smoke');
    else if (path.startsWith('packages/')) enable(...groups);
    else enable(...groups);
  }
  return plan;
}
