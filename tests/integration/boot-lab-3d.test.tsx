import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { I18nProvider } from '@/i18n/I18nProvider';
import BootLab3D, { HOVER, VIEWS, durationOf } from '@/labs/boot/BootLab3D';
import { BOOT_SCENARIOS, FAILURES, cpuBits, withFailure } from '@/simulations/boot/engine';
import { m01 } from '@/learning/lessons/en/m01';
import { labLink } from '@/curriculum/labLinks';

function renderLab(query = '') {
  return render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/lab/boot${query}`]}>
        <BootLab3D />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const sc = (id: string) => BOOT_SCENARIOS.find((s) => s.id === id)!;
const row = (label: string) => screen.getByText(label).parentElement!;

/** Every boot-lab query used by a lesson block (walks the lesson data, whatever its shape). */
function lessonQueries(): string[] {
  const out: string[] = [];
  const walk = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      if (o.labId === 'boot' && typeof o.query === 'string') out.push(o.query);
      Object.values(o).forEach(walk);
    }
  };
  walk(m01);
  return out;
}

describe('Boot lab (3D)', () => {
  it('opens on UEFI + Linux at step 1 with the engine’s first step', () => {
    const s = sc('uefi-linux');
    renderLab();
    expect(screen.getByText(`STEP 1 OF ${s.steps.length}`)).toBeTruthy();
    expect(within(row('CPU runs')).getByText(s.steps[0].run)).toBeTruthy();
  });

  it('a step from the URL shows that step’s file, CPU run and mode bits from the engine', async () => {
    const s = sc('uefi-linux');
    const i = s.steps.findIndex((x) => x.file && !x.file.missing);
    const st = s.steps[i];
    renderLab(`?scenario=uefi-linux&step=${i + 1}&freeze=0.5`);
    // The lab seeks to a linked step just after its first render.
    expect(await screen.findByText(`STEP ${i + 1} OF ${s.steps.length}`)).toBeTruthy();
    expect(within(row('CPU runs')).getByText(st.run)).toBeTruthy();
    expect(within(row('File read')).getByText(st.file!.name)).toBeTruthy();
    const bits = cpuBits(st);
    const cpu = screen.getByRole('group', { name: 'The CPU' });
    expect(within(cpu).getByText(`CR0.PE=${bits.pe}`)).toBeTruthy();
    expect(within(cpu).getByText(`CR0.PG=${bits.pg}`)).toBeTruthy();
    expect(within(cpu).getByText(`EFER.LMA=${bits.lma}`)).toBeTruthy();
  });

  it('a failure opens one step before it fails, and the failing step shows the real message', async () => {
    const f = FAILURES.find((x) => x.id === 'noBootDevice')!;
    const steps = withFailure(sc(f.scenario), f);
    const at = steps.findIndex((s) => s.fail);
    expect(at).toBeGreaterThan(0);
    const first = renderLab(`?scenario=${f.scenario}&fail=${f.id}`);
    expect(await screen.findByText(`STEP ${at} OF ${steps.length}`)).toBeTruthy();
    first.unmount();

    const failStep = steps.findIndex((s) => s.key.startsWith('fail.'));
    renderLab(`?scenario=${f.scenario}&fail=${f.id}&step=${failStep + 1}&freeze=0.5`);
    const diag = await screen.findByRole('group', { name: 'Diagnosis' });
    // The firmware's own words, line by line, exactly as the engine records them.
    for (const line of f.message.split('\n')) expect(diag.textContent).toContain(line);
  });

  it('every boot path has a typical time for every step, and the timeline total is their sum', () => {
    for (const s of BOOT_SCENARIOS) for (const st of s.steps) expect(durationOf(st), `${s.id} ${st.key}`).toBeGreaterThan(0);
    const s = sc('uefi-linux');
    const total = s.steps.reduce((a, x) => a + durationOf(x), 0);
    renderLab('?scenario=uefi-linux&freeze=0.5');
    expect(screen.getByText(`Total: ${(total / 1000).toFixed(1)} s`)).toBeTruthy();
  });

  it('every lesson link and topic link opens a real path, step, view, failure and part', () => {
    const queries = [...lessonQueries(), ...['m01-booting', 'm01-bios-uefi', 'm01-bootloaders', 'm01-kernel-init'].map((t) => labLink('boot', t).split('?')[1] ?? '')];
    expect(queries.length).toBeGreaterThan(30);
    for (const q of queries) {
      const p = new URLSearchParams(q);
      const s = BOOT_SCENARIOS.find((x) => x.id === (p.get('scenario') ?? 'uefi-linux'));
      expect(s, q).toBeTruthy();
      const fail = p.get('fail');
      const f = fail ? FAILURES.find((x) => x.id === fail && x.scenario === s!.id) : undefined;
      if (fail) expect(f, q).toBeTruthy();
      const steps = f ? withFailure(s!, f) : s!.steps;
      const step = p.get('step');
      if (step) expect(Number(step), q).toBeGreaterThanOrEqual(1), expect(Number(step), q).toBeLessThanOrEqual(steps.length);
      const view = p.get('view');
      if (view) expect(VIEWS as readonly string[], q).toContain(view);
      const pick = p.get('pick');
      if (pick) expect(HOVER as string[], q).toContain(pick);
    }
  });
});
