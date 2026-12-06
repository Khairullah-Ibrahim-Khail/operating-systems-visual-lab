import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { VisualId } from '@/learning/lessons/lesson.types';

/**
 * Visual components that lessons can embed by id. Components are language-
 * neutral (their labels come from the UI message files), so every locale's
 * lessons reuse the same diagrams and simulations.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VISUALS: Partial<Record<VisualId, LazyExoticComponent<ComponentType<any>>>> = {};

export { lazy };
