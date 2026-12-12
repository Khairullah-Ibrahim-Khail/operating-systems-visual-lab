import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LabShell, PRESENT_OPENING_MS, PRESENT_RESTART_MS, type LabShellProps } from '@/labs/shell/LabShell';

function props(over: Partial<LabShellProps> = {}): LabShellProps {
  return {
    crumbs: ['Tech', 'Topic', 'Lab'],
    lessonTo: '/topic/x',
    lessonLabel: 'Read the lesson',
    fig: 'FIG. 1',
    figText: 'A machine',
    showLabel: 'Show',
    toggles: [{ id: 'labels', label: 'Labels', on: true }],
    onToggle: () => undefined,
    narrow: false,
    title: <h1>Title</h1>,
    cardA: <div>card A</div>,
    cardB: <div>card B</div>,
    cardC: <div>card C</div>,
    stage: (ins) => <div data-testid="stage">{`${ins.top}/${ins.bottom}`}</div>,
    ...over,
  };
}

const wrap = (p: LabShellProps) =>
  render(
    <MemoryRouter>
      <LabShell {...p} />
    </MemoryRouter>,
  );

describe('LabShell', () => {
  it('shows every card, the stage and the lesson link', () => {
    wrap(props());
    for (const t of ['card A', 'card B', 'card C', 'A machine', 'FIG. 1']) expect(screen.getByText(t)).toBeTruthy();
    expect(screen.getByTestId('stage')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Read the lesson/ }).getAttribute('href')).toBe('/topic/x');
  });

  it('passes layer toggles and the view switch back to the lab', () => {
    const onToggle = vi.fn();
    const onChange = vi.fn();
    wrap(
      props({
        onToggle,
        views: { label: 'View', value: '3d', options: [{ id: '3d', label: '3D' }, { id: '2d', label: '2D' }], onChange },
      }),
    );
    fireEvent.click(screen.getByLabelText('Labels'));
    expect(onToggle).toHaveBeenCalledWith('labels', false);
    expect(screen.getByRole('radio', { name: '3D' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: '2D' }));
    expect(onChange).toHaveBeenCalledWith('2d');
  });

  it('Present plays the story, shows the caption, and Exit stops it', () => {
    const player = { playing: false, atEnd: false, play: vi.fn(), pause: vi.fn() };
    wrap(
      props({
        present: {
          start: 'Present',
          stop: 'Exit',
          play: 'Play',
          pause: 'Pause',
          player,
          caption: { badge: 'Walk', badgeColor: 'red', heading: 'Access 3 of 9', counter: '7 / 90', body: <p>Big words</p> },
        },
      }),
    );
    expect(screen.queryByText('Big words')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Present/ }));
    expect(player.play).toHaveBeenCalled();
    expect(screen.getByText('Big words')).toBeTruthy();
    expect(screen.getByText('WALK')).toBeTruthy();
    expect(screen.getByText('7 / 90')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Exit/ }));
    expect(player.pause).toHaveBeenCalled();
    expect(screen.queryByText('Big words')).toBeNull();
  });

  it('while presenting, starts again after the last step', () => {
    vi.useFakeTimers();
    try {
      const player = { playing: false, atEnd: true, play: vi.fn(), pause: vi.fn() };
      const present = {
        start: 'Present',
        stop: 'Exit',
        play: 'Play',
        pause: 'Pause',
        player,
        caption: { badge: 'Access', badgeColor: 'grey', heading: 'h', counter: '90 / 90', body: 'end' },
      };
      wrap(props({ present }));
      fireEvent.click(screen.getByRole('button', { name: /Present/ }));
      player.play.mockClear();
      act(() => {
        vi.advanceTimersByTime(PRESENT_RESTART_MS + 10);
      });
      expect(player.play).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Present opens with the dedication card, which goes after a few seconds', () => {
    vi.useFakeTimers();
    try {
      const player = { playing: true, atEnd: false, play: vi.fn(), pause: vi.fn() };
      const present = {
        start: 'Present',
        stop: 'Exit',
        play: 'Play',
        pause: 'Pause',
        player,
        caption: { badge: 'a', badgeColor: 'red', heading: 'h', counter: 'c', body: 'b' },
      };
      wrap(props({ present }));
      expect(screen.queryByText('Khairullah Ibrahim Khail')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Present/ }));
      expect(screen.getByText('Khairullah Ibrahim Khail')).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(PRESENT_OPENING_MS + 10);
      });
      expect(screen.queryByText('Khairullah Ibrahim Khail')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('on a phone: one column, no Present button, and the parts list is shown', () => {
    wrap(
      props({
        narrow: true,
        legend: <ol><li>1 CPU core</li></ol>,
        present: {
          start: 'Present',
          stop: 'Exit',
          play: 'Play',
          pause: 'Pause',
          player: { playing: false, atEnd: false, play: () => undefined, pause: () => undefined },
          caption: { badge: 'a', badgeColor: 'red', heading: 'h', counter: 'c', body: 'b' },
        },
      }),
    );
    expect(screen.queryByRole('button', { name: /Present/ })).toBeNull();
    expect(screen.getByText('1 CPU core')).toBeTruthy();
    expect(screen.getByTestId('stage').textContent).toBe('0/0');
  });
});
