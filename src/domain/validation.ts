import { STORY_POINT_SCALE, PRIORITIES, type Errors, type Priority, type Sprint } from './types';
import { diffDays, isValidDate } from './dates';

export const MAX_SPRINT_DAYS = 31; // Guía Scrum: el Sprint dura un mes o menos

const blank = (s: unknown) => typeof s !== 'string' || s.trim().length === 0;

export interface ProjectInput { name: string; description: string; productGoal: string; wipLimit: number }

export function validateProjectInput(i: ProjectInput, existingNames: string[]): Errors {
  const e: Errors = {};
  if (blank(i.name)) e.name = 'El nombre del proyecto es obligatorio.';
  else if (i.name.trim().length > 80) e.name = 'El nombre no puede exceder 80 caracteres.';
  else if (existingNames.some((n) => n.trim().toLowerCase() === i.name.trim().toLowerCase()))
    e.name = 'Ya existe un proyecto con ese nombre.';
  if (blank(i.productGoal)) e.productGoal = 'El Product Goal es obligatorio.';
  else if (i.productGoal.trim().length > 300) e.productGoal = 'El Product Goal no puede exceder 300 caracteres.';
  if (i.description && i.description.length > 1000) e.description = 'La descripción no puede exceder 1000 caracteres.';
  if (!Number.isInteger(i.wipLimit) || i.wipLimit < 1 || i.wipLimit > 20)
    e.wipLimit = 'El límite WIP debe ser un entero entre 1 y 20.';
  return e;
}

export interface ItemInput {
  title: string;
  description: string;
  priority: Priority;
  storyPoints: number | null;
  dueDate: string | null;
}

export function validateStoryPoints(sp: unknown): string | null {
  if (sp === null) return null;
  if (typeof sp !== 'number' || !(STORY_POINT_SCALE as readonly number[]).includes(sp))
    return `La estimación debe ser uno de: ${STORY_POINT_SCALE.join(', ')}.`;
  return null;
}

export function validateItemInput(i: ItemInput): Errors {
  const e: Errors = {};
  if (blank(i.title)) e.title = 'El título es obligatorio.';
  else if (i.title.trim().length > 120) e.title = 'El título no puede exceder 120 caracteres.';
  if (i.description && i.description.length > 1000) e.description = 'La descripción no puede exceder 1000 caracteres.';
  if (!PRIORITIES.includes(i.priority)) e.priority = 'Selecciona una prioridad MoSCoW válida.';
  const spErr = validateStoryPoints(i.storyPoints);
  if (spErr) e.storyPoints = spErr;
  if (i.dueDate !== null && !isValidDate(i.dueDate)) e.dueDate = 'La fecha compromiso no es válida (AAAA-MM-DD).';
  return e;
}

export interface SprintInput { name: string; goal: string; startDate: string; endDate: string }

export function validateSprintInput(i: SprintInput, others: Sprint[]): Errors {
  const e: Errors = {};
  if (blank(i.name)) e.name = 'El nombre del sprint es obligatorio.';
  else if (i.name.trim().length > 60) e.name = 'El nombre no puede exceder 60 caracteres.';
  if (blank(i.goal)) e.goal = 'El Sprint Goal es obligatorio.';
  else if (i.goal.trim().length > 300) e.goal = 'El Sprint Goal no puede exceder 300 caracteres.';
  const okStart = isValidDate(i.startDate);
  const okEnd = isValidDate(i.endDate);
  if (!okStart) e.startDate = 'La fecha de inicio es obligatoria y debe ser válida.';
  if (!okEnd) e.endDate = 'La fecha de fin es obligatoria y debe ser válida.';
  if (okStart && okEnd) {
    const len = diffDays(i.startDate, i.endDate) + 1;
    if (len < 1) e.endDate = 'La fecha de fin no puede ser anterior al inicio.';
    else if (len > MAX_SPRINT_DAYS) e.endDate = `El sprint no puede durar más de ${MAX_SPRINT_DAYS} días.`;
    else {
      const clash = others.find((s) => i.startDate <= s.endDate && i.endDate >= s.startDate);
      if (clash) e.startDate = `Las fechas se traslapan con "${clash.name}".`;
    }
  }
  return e;
}
