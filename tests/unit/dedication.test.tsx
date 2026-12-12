import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  DEDICATION,
  DedicationNote,
  DedicationToggle,
  setDedicationOn,
  type DedicationTiming,
} from '@/shared/components/Dedication';

const timing: DedicationTiming = { every: 10_000, show: 6_000 };

describe('DedicationNote', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    act(() => setDedicationOn(true));
  });
  afterEach(() => vi.useRealTimers());

  it('uses the chosen prayer, with (ج) after Allah, and the name below', () => {
    expect(DEDICATION.ps).toBe('یا الله (ج)، زموږ ګران افغانستان بریالی، آباد او خوشحاله وساته.');
    expect(DEDICATION.en).toBe('O Allah (ج), keep our beloved Afghanistan successful, prosperous and happy.');
    expect(DEDICATION.nameEn).toBe('Khairullah Ibrahim Khail');
  });

  it('appears after 10 s in a random corner, stays 6 s, and comes back 10 s later', () => {
    // random() = 0.5 → corner index 1 (bottom right).
    render(<DedicationNote timing={timing} random={() => 0.5} />);
    act(() => void vi.advanceTimersByTime(9_999));
    expect(screen.queryByRole('note')).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    const note = screen.getByRole('note');
    expect(note.style.opacity).toBe('1');
    expect(note.style.right).toBe('12px');
    expect(note.style.bottom).toBe('12px');
    expect(note.className).toContain('pointer-events-none');
    expect(note.textContent).toContain('Khairullah Ibrahim Khail');
    act(() => void vi.advanceTimersByTime(6_000));
    expect(screen.getByRole('note', { hidden: true }).style.opacity).toBe('0');
    act(() => void vi.advanceTimersByTime(9_999));
    expect(screen.getByRole('note', { hidden: true }).style.opacity).toBe('0');
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByRole('note').style.opacity).toBe('1');
  });

  it('the checkbox turns it off everywhere and back on', () => {
    render(
      <>
        <DedicationToggle label="Prayer message" />
        <DedicationNote timing={timing} random={() => 0} />
      </>,
    );
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('note')).toBeTruthy();
    const box = screen.getByLabelText('Prayer message') as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
    expect(screen.queryByRole('note', { hidden: true })).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.queryByRole('note', { hidden: true })).toBeNull();
    fireEvent.click(box);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('note')).toBeTruthy();
  });

  it('stops its timers when it goes away', () => {
    const { unmount } = render(<DedicationNote timing={timing} random={() => 0} />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
