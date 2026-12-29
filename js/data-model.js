// SPDX-License-Identifier: GPL-2.0-only
/**
 * js/data-model.js
 * Pure domain model, strict schema sanitization, HTML/JS attribute escaping,
 * LocalDate calendar math, chronological sorting, and progress calculation.
 */

import { t, getLanguage } from './i18n.js';

export const GENERAL_TASKS_ID = 'general-tasks';

export const PRESET_COLORS = [
  '#3b82f7', // Gorit Primary Blue (designated)
  '#2563eb', // Deep Blue
  '#06b6d4', // Cyan
  '#10b981', // Emerald
  '#84cc16', // Lime
  '#f59e0b', // Amber
  '#f97316', // Orange
  '#ef4444', // Red
  '#ec4899', // Pink
  '#8b5cf6', // Purple
  '#64748b'  // Slate
];

export const PRESET_EMOJIS = [
  '📚', '🧠', '🩺', '🫀', '🔬', '🧬', '💊', '💉',
  '🧪', '📝', '💻', '🎨', '⚖️', '🌍', '📐', '📊',
  '⚡', '🎯', '💡', '🏅', '📌', '🎓', '🦴', '🏥'
];

export const NOTO_EMOJI_3D_BASE_URL = 'https://cdn.jsdelivr.net/gh/googlefonts/noto-emoji@main/3D/png/128';

/**
 * Maps a Unicode emoji string to its Google Noto Emoji 3D PNG URL.
 * Strips variation selector U+FE0F to match noto-emoji filename convention.
 * Returns null for empty strings or Material Symbol ligature names.
 */
export function getNotoEmoji3DUrl(emoji) {
  if (!emoji || typeof emoji !== 'string') return null;
  const trimmed = emoji.trim();
  if (!trimmed || /^[a-z0-9_]+$/i.test(trimmed)) return null;
  const codepoints = Array.from(trimmed)
    .map(ch => ch.codePointAt(0))
    .filter(cp => cp !== undefined && cp !== 0xfe0f && cp !== 0xfe0e)
    .map(cp => cp.toString(16).toLowerCase().padStart(4, '0'));
  if (codepoints.length === 0) return null;
  return `${NOTO_EMOJI_3D_BASE_URL}/emoji_u${codepoints.join('_')}.png`;
}

/**
 * Renders a Unicode emoji as a Noto Emoji 3D <img> with a data-emoji-fallback
 * attribute so missing custom codepoints gracefully revert to native glyph text.
 */
export function renderEmojiHtml(emoji, options = {}) {
  const safeEmoji = escapeHtml(emoji || '');
  const idAttr = options.id ? ` id="${escapeHtml(options.id)}"` : '';
  const extraClass = options.className ? ` ${escapeHtml(options.className)}` : '';
  const url = getNotoEmoji3DUrl(emoji);
  if (!url) {
    return `<span${idAttr} class="subject-emoji-icon${extraClass}">${safeEmoji}</span>`;
  }
  return `<img${idAttr} class="noto-3d-emoji${extraClass}" src="${escapeHtml(url)}" alt="${safeEmoji}" data-emoji-fallback="${safeEmoji}" loading="lazy" decoding="async" draggable="false" />`;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function randomSuffix() {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0].toString(36).slice(0, 6);
  }
  return Math.random().toString(36).slice(2, 8);
}

export function generateSafeId(prefix = 'id') {
  const safePrefix = String(prefix || 'id').replace(/[^a-zA-Z0-9_-]/g, '') || 'id';
  return `${safePrefix}-${Date.now()}-${randomSuffix()}`;
}

export function sanitizeEntityId(rawId, prefix = 'id', seenIds = null) {
  let candidate = typeof rawId === 'string' ? rawId.trim() : '';
  if (!SAFE_ID_RE.test(candidate)) {
    candidate = generateSafeId(prefix);
  }
  if (seenIds) {
    while (seenIds.has(candidate)) {
      candidate = generateSafeId(prefix);
    }
    seenIds.add(candidate);
  }
  return candidate;
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Escapes a value for safe interpolation inside a single-quoted JS string literal
 * within a double-quoted HTML event attribute: onclick="fn('${escapeJsAttr(id)}')"
 */
export function escapeJsAttr(str) {
  if (str === null || str === undefined) return '';
  const jsEscaped = String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '')
    .replace(/\n/g, '\\n');
  return escapeHtml(jsEscaped);
}

export function sanitizeImageUrl(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://gorit.camblu.org';
    const parsed = new URL(url.trim(), base);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    // invalid URL
  }
  return null;
}

export function sanitizeColor(color) {
  if (!color || typeof color !== 'string') return '#3b82f7';
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return '#3b82f7';
}

export function sanitizeIcon(icon, fallback = '📚') {
  if (!icon || typeof icon !== 'string') return fallback;
  const trimmed = icon.trim();
  if (!trimmed) return fallback;
  return Array.from(trimmed).slice(0, 24).join('');
}

export function parseLocalDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(0);
  d.setFullYear(year, month - 1, day);
  d.setHours(0, 0, 0, 0);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) {
    return null;
  }
  return d;
}

export function sanitizeDateStr(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  return parseLocalDate(trimmed) ? trimmed : null;
}

export function isGeneralSubject(subject) {
  return Boolean(subject && (subject.isPinned || subject.id === GENERAL_TASKS_ID || subject.isGeneralTasks));
}

export function hasMeaningfulSemesterDates(semesterDates) {
  return Boolean(
    semesterDates
    && sanitizeDateStr(semesterDates.startDate)
    && sanitizeDateStr(semesterDates.endDate)
  );
}

export function hasMeaningfulUserData(subjects, semesterDates = null) {
  if (hasMeaningfulSemesterDates(semesterDates)) return true;
  if (!Array.isArray(subjects) || subjects.length === 0) return false;
  return subjects.some(sub => {
    if (!isGeneralSubject(sub)) return true;
    const contents = sub.contents || [];
    if (contents.length > 1) return true;
    return contents.some(c => (c.todos && c.todos.length > 0) || Boolean(c.completed));
  });
}

export function normalizeTodo(rawTodo, seenTodoIds = null) {
  if (!rawTodo || typeof rawTodo !== 'object') return null;
  const title = String(rawTodo.title ?? '').trim().slice(0, 1000);
  if (!title) return null;
  return {
    id: sanitizeEntityId(rawTodo.id, 'td', seenTodoIds),
    title,
    completed: Boolean(rawTodo.completed),
    dueDate: sanitizeDateStr(rawTodo.dueDate),
    dailyReminder: Boolean(rawTodo.dailyReminder)
  };
}

export function normalizeContent(rawContent, seenContentIds = null) {
  if (!rawContent || typeof rawContent !== 'object') return null;
  const rawId = rawContent.id === 'general-content-default'
    ? 'general-content-default'
    : rawContent.id;
  const seenTodoIds = new Set();
  const todos = Array.isArray(rawContent.todos)
    ? rawContent.todos.slice(0, 500).map(td => normalizeTodo(td, seenTodoIds)).filter(Boolean)
    : [];

  const legacyCompleted = rawContent.completed !== undefined
    ? Boolean(rawContent.completed)
    : Boolean(rawContent.isCompleted);

  const completed = todos.length > 0
    ? todos.every(td => td.completed)
    : legacyCompleted;

  const title = String(rawContent.title ?? '').trim().slice(0, 500) || t('general_tasks_default_content');

  return {
    id: sanitizeEntityId(rawId, 'cnt', seenContentIds),
    title,
    examDate: sanitizeDateStr(rawContent.examDate),
    notes: typeof rawContent.notes === 'string' ? rawContent.notes.slice(0, 5000) : '',
    completed,
    todos
  };
}

export function normalizeSubject(rawSubject, seenSubjectIds = null, seenContentIds = null) {
  if (!rawSubject || typeof rawSubject !== 'object') return null;
  const isGeneral = isGeneralSubject(rawSubject);
  const id = isGeneral
    ? sanitizeEntityId(GENERAL_TASKS_ID, 'sub', seenSubjectIds)
    : sanitizeEntityId(rawSubject.id, 'sub', seenSubjectIds);

  const icon = sanitizeIcon(rawSubject.icon || rawSubject.emoji, isGeneral ? '📌' : '📚');
  const rawName = String(rawSubject.name ?? '').trim().slice(0, 500);
  const name = rawName || (isGeneral ? t('general_tasks_title') : 'Disciplina');
  const code = String(rawSubject.code ?? '').trim().slice(0, 100);
  const color = sanitizeColor(rawSubject.color);

  const localContentIds = seenContentIds || new Set();
  const contents = Array.isArray(rawSubject.contents)
    ? rawSubject.contents.slice(0, 500).map(c => normalizeContent(c, localContentIds)).filter(Boolean)
    : [];

  const normalized = {
    id,
    name,
    code,
    color,
    icon,
    emoji: icon,
    contents
  };

  if (isGeneral) {
    normalized.isPinned = true;
    normalized.isGeneralTasks = true;
  }

  return normalized;
}

export function normalizeSubjectsList(rawSubjects) {
  if (!Array.isArray(rawSubjects)) return [];
  const seenSubjectIds = new Set();
  const seenContentIds = new Set();
  const result = [];
  let hasGeneral = false;

  for (const item of rawSubjects.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    if (isGeneralSubject(item)) {
      if (hasGeneral) continue;
      hasGeneral = true;
    }
    const normalized = normalizeSubject(item, seenSubjectIds, seenContentIds);
    if (normalized) result.push(normalized);
  }
  return result;
}

/**
 * Strictly allowlists fields from a shared subject document so untrusted properties
 * (such as isPinned, isGeneralTasks, or crafted IDs) can never be injected.
 */
export function normalizeSharedSubjectPayload(rawSubjectData) {
  if (!rawSubjectData || typeof rawSubjectData !== 'object') return null;
  const name = String(rawSubjectData.name ?? '').trim().slice(0, 500);
  if (!name) return null;

  const icon = sanitizeIcon(rawSubjectData.icon || rawSubjectData.emoji, '📚');
  const code = String(rawSubjectData.code ?? '').trim().slice(0, 100);
  const color = sanitizeColor(rawSubjectData.color);
  const rawContents = Array.isArray(rawSubjectData.contents) ? rawSubjectData.contents.slice(0, 500) : [];

  const seenContentIds = new Set();
  const contents = rawContents
    .filter(c => c && typeof c === 'object' && String(c.title ?? '').trim())
    .map(c => ({
      id: sanitizeEntityId(null, 'cnt', seenContentIds),
      title: String(c.title ?? '').trim().slice(0, 500),
      examDate: sanitizeDateStr(c.examDate),
      notes: typeof c.notes === 'string' ? c.notes.slice(0, 5000) : '',
      completed: false,
      todos: []
    }));

  return {
    id: generateSafeId('sub'),
    name,
    code,
    color,
    icon,
    emoji: icon,
    contents
  };
}

// --- Local Date & Formatting Helpers ---
export function getLocalTodayDateStr() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDate(dateStr) {
  const d = parseLocalDate(dateStr);
  if (!d) return '';
  return d.toLocaleDateString(getLanguage(), { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatShortDate(dateStr) {
  const d = parseLocalDate(dateStr);
  if (!d) return '';
  return d.toLocaleDateString(getLanguage(), { day: '2-digit', month: '2-digit' });
}

export function getExamStatus(dateStr) {
  const examDate = parseLocalDate(dateStr);
  if (!examDate) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diffTime = examDate.getTime() - today.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const passed = Math.abs(diffDays);
    return {
      type: 'past',
      icon: 'history',
      badgeClass: 'exam-past',
      text: passed === 1 ? t('passed_yesterday') : t('days_ago', { days: passed }),
      days: diffDays
    };
  }
  if (diffDays === 0) {
    return {
      type: 'urgent',
      icon: 'priority_high',
      badgeClass: 'exam-urgent',
      text: t('exam_today'),
      days: 0
    };
  }
  if (diffDays === 1) {
    return {
      type: 'urgent',
      icon: 'warning',
      badgeClass: 'exam-urgent',
      text: t('exam_tomorrow'),
      days: 1
    };
  }
  if (diffDays <= 3) {
    return {
      type: 'urgent',
      icon: 'alarm',
      badgeClass: 'exam-urgent',
      text: `${t('exam_in_days', { days: diffDays })} (${formatDate(dateStr)})`,
      days: diffDays
    };
  }
  if (diffDays <= 7) {
    return {
      type: 'soon',
      icon: 'event',
      badgeClass: 'exam-soon',
      text: `${t('exam_in_days', { days: diffDays })} (${formatDate(dateStr)})`,
      days: diffDays
    };
  }
  return {
    type: 'future',
    icon: 'event',
    badgeClass: 'exam-future',
    text: `${t('exam_in_days', { days: diffDays })} (${formatDate(dateStr)})`,
    days: diffDays
  };
}

export function getSubjectNextExam(subject) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let nearestUpcoming = null;
  let nearestUpcomingDiff = Infinity;
  let latestPast = null;
  let latestPastDiff = -Infinity;

  (subject.contents || []).forEach(content => {
    if (!content.examDate) return;
    const d = parseLocalDate(content.examDate);
    if (!d) return;

    const diff = d.getTime() - today.getTime();
    if (diff >= 0) {
      if (diff < nearestUpcomingDiff) {
        nearestUpcomingDiff = diff;
        nearestUpcoming = {
          dateStr: content.examDate,
          date: d,
          contentId: content.id,
          contentTitle: content.title,
          days: Math.round(diff / (1000 * 60 * 60 * 24))
        };
      }
    } else if (diff > latestPastDiff) {
      latestPastDiff = diff;
      latestPast = {
        dateStr: content.examDate,
        date: d,
        contentId: content.id,
        contentTitle: content.title,
        days: Math.round(diff / (1000 * 60 * 60 * 24))
      };
    }
  });

  return { nearestUpcoming, latestPast };
}

export function sortSubjectsChronologically(subjects) {
  const pinned = [];
  const unpinned = [];

  subjects.forEach(s => {
    if (isGeneralSubject(s)) {
      pinned.push(s);
    } else {
      unpinned.push(s);
    }
  });

  unpinned.sort((a, b) => {
    const examA = getSubjectNextExam(a);
    const examB = getSubjectNextExam(b);

    const hasUpcomingA = Boolean(examA.nearestUpcoming);
    const hasUpcomingB = Boolean(examB.nearestUpcoming);

    if (hasUpcomingA && hasUpcomingB) {
      const diff = examA.nearestUpcoming.date.getTime() - examB.nearestUpcoming.date.getTime();
      if (diff !== 0) return diff;
      return (a.name || '').localeCompare(b.name || '');
    }
    if (hasUpcomingA && !hasUpcomingB) return -1;
    if (!hasUpcomingA && hasUpcomingB) return 1;

    const hasPastA = Boolean(examA.latestPast);
    const hasPastB = Boolean(examB.latestPast);

    if (hasPastA && hasPastB) {
      const diff = examB.latestPast.date.getTime() - examA.latestPast.date.getTime();
      if (diff !== 0) return diff;
    } else if (hasPastA && !hasPastB) {
      return -1;
    } else if (!hasPastA && hasPastB) {
      return 1;
    }

    return (a.name || '').localeCompare(b.name || '');
  });

  return [...pinned, ...unpinned];
}

export function sortContentsChronologically(contents) {
  return [...contents].sort((a, b) => {
    const dateA = parseLocalDate(a.examDate);
    const dateB = parseLocalDate(b.examDate);

    if (dateA && dateB) {
      return dateA.getTime() - dateB.getTime();
    }
    if (dateA && !dateB) return -1;
    if (!dateA && dateB) return 1;
    return (a.title || '').localeCompare(b.title || '');
  });
}

export function sortTodosByPriority(todos) {
  const todayStr = getLocalTodayDateStr();
  return [...todos].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;

    const aDueTodayOrPast = Boolean(a.dueDate && a.dueDate <= todayStr);
    const bDueTodayOrPast = Boolean(b.dueDate && b.dueDate <= todayStr);
    if (aDueTodayOrPast !== bDueTodayOrPast) return aDueTodayOrPast ? -1 : 1;

    if (Boolean(a.dailyReminder) !== Boolean(b.dailyReminder)) {
      return a.dailyReminder ? -1 : 1;
    }

    if (a.dueDate && b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;

    return 0;
  });
}

export function isContentCompleted(content) {
  if (!content) return false;
  if (content.todos && content.todos.length > 0) {
    return content.todos.every(td => td.completed);
  }
  return Boolean(content.completed);
}

export function getContentProgress(content) {
  const todos = content.todos || [];
  const total = todos.length;
  if (total === 0) {
    const isDone = Boolean(content.completed);
    return {
      total: 1,
      completed: isDone ? 1 : 0,
      percent: isDone ? 100 : 0,
      hasTodos: false
    };
  }

  const completed = todos.filter(td => td.completed).length;
  const percent = Math.round((completed / total) * 100);
  return {
    total,
    completed,
    percent,
    hasTodos: true
  };
}

export function getSubjectProgress(subject) {
  const contents = subject.contents || [];
  let total = 0;
  let completed = 0;
  let hasAnyTodos = false;

  contents.forEach(c => {
    const p = getContentProgress(c);
    total += p.total;
    completed += p.completed;
    if (p.hasTodos) hasAnyTodos = true;
  });

  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, percent, contentsCount: contents.length, hasAnyTodos };
}

export function isSubjectAllDone(subject) {
  const contents = subject.contents || [];
  if (contents.length === 0) return false;
  return contents.every(c => isContentCompleted(c));
}

export function getSemesterElapsedStats(startDateStr, endDateStr) {
  const start = parseLocalDate(startDateStr);
  const end = parseLocalDate(endDateStr);
  if (!start || !end || end.getTime() <= start.getTime()) {
    return { configured: false, percent: 0, elapsedDays: 0, totalDays: 0 };
  }

  const msPerDay = 1000 * 60 * 60 * 24;
  const totalDays = Math.round((end.getTime() - start.getTime()) / msPerDay);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const rawElapsedDays = Math.round((today.getTime() - start.getTime()) / msPerDay);
  const elapsedDays = Math.min(totalDays, Math.max(0, rawElapsedDays));
  const percent = Math.min(100, Math.max(0, Math.round((elapsedDays / totalDays) * 100)));

  return { configured: true, percent, elapsedDays, totalDays };
}
