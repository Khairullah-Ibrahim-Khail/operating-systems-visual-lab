import { describe, expect, it } from 'vitest';
import { initNames, runNames, type NamesStep } from '@/simulations/fs/dirs';

const reads = (steps: NamesStep[]) => steps.filter((s) => s.kind === 'readDir').map((s) => `${s.data.dir}`);
const last = (steps: NamesStep[], kind: string) => steps.filter((s) => s.kind === kind).at(-1)!;

describe('directory structures (Silberschatz §13.3)', () => {
  it('single level: sara cannot have a notes.txt because ali already has one', () => {
    const steps = runNames('single', [{ op: 'create', user: 'sara', path: 'notes.txt' }]);
    expect(last(steps, 'clash').data).toMatchObject({ name: 'notes.txt', owner: 'ali' });
  });
  it('two level: each user has a notes.txt; another user reaches it as ali/notes.txt through the MFD', () => {
    const own = runNames('two', [{ op: 'open', user: 'ali', path: 'notes.txt' }]);
    expect(reads(own)).toEqual(['UFD ali']);
    const other = runNames('two', [{ op: 'open', user: 'sara', path: 'ali/notes.txt' }]);
    expect(reads(other)).toEqual(['MFD', 'UFD ali']);
    expect(last(other, 'found').data).toMatchObject({ name: 'notes.txt', file: 1 });
  });
  it('two level has no subdirectories', () => {
    expect(runNames('two', [{ op: 'mkdir', user: 'ali', path: 'docs' }]).some((s) => s.kind === 'noSubdir')).toBe(true);
  });
  it('tree: an absolute path reads one directory per name; a relative one starts at the current directory', () => {
    const abs = runNames('tree', [{ op: 'open', user: 'ali', path: '/home/ali/docs/report.pdf' }]);
    expect(reads(abs)).toEqual(['/', '/home', '/home/ali', '/home/ali/docs']);
    const rel = runNames('tree', [{ op: 'open', user: 'ali', path: '../sara/todo.txt', cwd: 'ali' }]);
    expect(rel.find((s) => s.kind === 'dotdot')!.data).toEqual({ from: '/home/ali', to: '/home' });
    expect(reads(rel)).toEqual(['/home', '/home/sara']);
  });
  it('a directory read the second time comes from RAM', () => {
    const steps = runNames('tree', [
      { op: 'open', user: 'ali', path: '/home/ali/notes.txt' },
      { op: 'open', user: 'ali', path: '/home/ali/notes.txt' },
    ]);
    expect(steps.filter((s) => s.kind === 'readDir').map((s) => s.io)).toEqual(['read', 'read', 'read', 'cached', 'cached', 'cached']);
  });
  it('acyclic graph: a second name keeps the file alive after the first name is removed', () => {
    const steps = runNames('acyclic', [
      { op: 'link', user: 'ali', from: '/home/ali/notes.txt', to: '/home/sara/shared.txt' },
      { op: 'unlink', user: 'ali', path: '/home/ali/notes.txt' },
      { op: 'open', user: 'sara', path: '/home/sara/shared.txt' },
    ]);
    expect(last(steps, 'linkAdd').data.links).toBe(2);
    expect(last(steps, 'unlinkName').data.links).toBe(1);
    // notes.txt was the first file of the tree: block 20.
    expect(last(steps, 'found').data.to).toBe('ssd:20');
  });
  it('general graph: docs/up points back to /home; a walk that forgets where it was never ends', () => {
    const naive = runNames('general', [{ op: 'walk', user: 'ali', path: '/home', remember: false }]);
    expect(last(naive, 'count').data).toEqual({ count: 8, visits: 12, stopped: 1 });
    const careful = runNames('general', [{ op: 'walk', user: 'ali', path: '/home', remember: true }]);
    expect(careful.filter((s) => s.kind === 'visit').map((s) => s.data.dir)).toEqual(['/home', '/home/ali', '/home/ali/docs', '/home/sara']);
    expect(careful.some((s) => s.kind === 'skipVisited' && s.data.dir === '/home')).toBe(true);
    expect(last(careful, 'count').data).toEqual({ count: 3, visits: 4, stopped: 0 });
  });
  it('mount: the walk crosses from the SSD to the stick at /mnt/usb', () => {
    const steps = runNames('mount', [{ op: 'open', user: 'ali', path: '/mnt/usb/photos/cat.jpg' }]);
    expect(steps.filter((s) => s.kind === 'readDir').map((s) => `${s.dev}:${s.block}`)).toEqual(['ssd:6', 'ssd:11', 'usb:2', 'usb:3']);
    expect(steps.find((s) => s.kind === 'mountCross')!.data).toEqual({ at: '/mnt/usb', dev: 'usb', root: 'usb:/' });
    expect(last(steps, 'found').data.to).toBe('usb:8');
  });
  it('link counts equal the number of names, in every structure', () => {
    for (const s of ['single', 'two', 'tree', 'acyclic', 'general', 'mount'] as const) {
      const st = initNames(s);
      for (const f of Object.values(st.files)) {
        const n = Object.values(st.dirs).flatMap((d) => d.entries).filter((e) => e.kind === 'file' && e.to === f.id).length;
        expect(f.links, `${s} ${f.id}`).toBe(n);
      }
    }
  });
});

describe('general graph: garbage collection', () => {
  // Removing "home" from "/" leaves /home named once, by /home/ali/docs/up. Its count is 1, never 0,
  // although nothing can reach it from the root any more. Only marking from the root finds it.
  const steps = runNames('general', [
    { op: 'unlinkDir', user: 'root', path: '/home' },
    { op: 'gc', user: 'root' },
  ]);
  it('the cut-off directory still has one name (docs/up), so its count is not zero', () => {
    expect(last(steps, 'unlinkDir').data).toEqual({ name: 'home', dir: '/', target: '/home', refs: 1 });
  });
  it('mark reaches only "/"; sweep frees /home, ali, sara, docs and their three files', () => {
    expect(steps.filter((s) => s.kind === 'gcMark').map((s) => s.data.dir)).toEqual(['/']);
    expect(steps.filter((s) => s.kind === 'gcFree').map((s) => s.data.dir)).toEqual(['/home', '/home/ali', '/home/sara', '/home/ali/docs']);
    const end = last(steps, 'done').state;
    expect(Object.keys(end.dirs)).toEqual(['root']);
    expect(Object.keys(end.files)).toEqual([]);
  });
  it('in a tree with no cut-off part, garbage collection frees nothing', () => {
    const t = runNames('tree', [{ op: 'gc', user: 'root' }]);
    expect(t.filter((s) => s.kind === 'gcMark')).toHaveLength(5);
    expect(t.some((s) => s.kind === 'gcFree')).toBe(false);
  });
});
