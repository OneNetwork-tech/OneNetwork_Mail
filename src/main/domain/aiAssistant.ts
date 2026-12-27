import type {
  AiDraftResult,
  AiProvider,
  AiSummaryResult,
  MeetingBriefResult
} from '../../shared/types';

export interface AiRuntimeConfig {
  provider: AiProvider;
  apiKey?: string | null;
  model?: string;
  baseUrl?: string;
}

async function callExternalLlm(
  prompt: string,
  config: AiRuntimeConfig,
  fetchImpl: typeof fetch
): Promise<string | null> {
  if (config.provider === 'local') return null;
  const hasCustomOpenAiBase = config.provider === 'openai' && Boolean(config.baseUrl?.trim());
  if (!config.apiKey && !hasCustomOpenAiBase) return null;

  try {
    if (config.provider === 'gemini') {
      if (!config.apiKey) return null;
      const model = config.model || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    if (config.provider === 'openai') {
      const base = (config.baseUrl?.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.apiKey) {
        headers.Authorization = `Bearer ${config.apiKey}`;
      }
      const res = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          model: config.model || 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3
        })
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return data.choices?.[0]?.message?.content?.trim() || null;
    }
  } catch {
    return null;
  }

  return null;
}

function extractSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 10);
}

const ACTION_REGEX = /\b(please|can we|could you|let us|need to|approve|review|confirm|deadline|friday|monday|tomorrow|schedule|sign-off|rsvp)\b/i;

export async function summarizeThreadAssistant(
  input: {
    subject: string;
    messages: Array<{ fromName: string; fromEmail: string; date: string; bodyText: string }>;
  },
  config: AiRuntimeConfig,
  fetchImpl: typeof fetch = fetch
): Promise<AiSummaryResult> {
  const joined = input.messages
    .map((m) => `From ${m.fromName} (${m.date}): ${m.bodyText}`)
    .join('\n\n');

  const external = await callExternalLlm(
    `Summarize this email thread concisely in 2 sentences, then list action items starting with "- ".\nSubject: ${input.subject}\n\n${joined.slice(0, 6000)}`,
    config,
    fetchImpl
  );

  if (external) {
    const lines = external.split('\n').map((l) => l.trim()).filter(Boolean);
    const actionItems = lines
      .filter((l) => l.startsWith('-') || l.startsWith('•'))
      .map((l) => l.replace(/^[-•]\s*/, ''));
    const summaryLines = lines.filter((l) => !l.startsWith('-') && !l.startsWith('•'));
    return {
      summary: summaryLines.join(' ') || external,
      actionItems,
      usedLocalFallback: false
    };
  }

  // Deterministic local extractive summary
  const allSentences = input.messages.flatMap((m) => extractSentences(m.bodyText));
  const summary =
    allSentences.slice(0, 2).join(' ') ||
    `${input.messages.length} message(s) regarding "${input.subject}".`;
  const actionItems = allSentences.filter((s) => ACTION_REGEX.test(s)).slice(0, 3);

  return {
    summary,
    actionItems,
    usedLocalFallback: true
  };
}

export async function draftReplyAssistant(
  input: {
    subject: string;
    fromName: string;
    latestBodyText: string;
    tone: 'concise' | 'friendly' | 'formal';
  },
  config: AiRuntimeConfig,
  fetchImpl: typeof fetch = fetch
): Promise<AiDraftResult> {
  const external = await callExternalLlm(
    `Write a ${input.tone} email reply to ${input.fromName} for subject "${input.subject}". Only output the reply body.\n\nOriginal message:\n${input.latestBodyText.slice(0, 3000)}`,
    config,
    fetchImpl
  );

  if (external) {
    return { bodyText: external, usedLocalFallback: false };
  }

  const firstName = input.fromName.split(/\s+/)[0] || 'there';
  const greeting = input.tone === 'formal' ? `Dear ${firstName},` : `Hi ${firstName},`;
  const closing = input.tone === 'formal' ? 'Best regards,' : input.tone === 'friendly' ? 'Warmly,' : 'Best,';
  const hasQuestion = input.latestBodyText.includes('?');
  const body = hasQuestion
    ? `${greeting}\n\nThanks for reaching out regarding "${input.subject}". That works on my end—happy to confirm details and lock in a time.\n\n${closing}`
    : `${greeting}\n\nThanks for the update on "${input.subject}". I've reviewed the details and will follow up shortly with next steps.\n\n${closing}`;

  return { bodyText: body, usedLocalFallback: true };
}

export async function generateMeetingBrief(
  input: {
    eventTitle: string;
    attendees: string[];
    recentEmails: Array<{ subject: string; fromName: string; date: string; snippet: string }>;
  },
  config: AiRuntimeConfig,
  fetchImpl: typeof fetch = fetch
): Promise<MeetingBriefResult> {
  const contextText = input.recentEmails
    .map((e) => `- ${e.subject} (${e.fromName}): ${e.snippet}`)
    .join('\n');

  const external = await callExternalLlm(
    `Prepare a brief 2-sentence pre-meeting overview for "${input.eventTitle}" with attendees ${input.attendees.join(', ')}.\nRecent emails:\n${contextText}`,
    config,
    fetchImpl
  );

  if (external) {
    return {
      summary: external,
      highlights: input.recentEmails.slice(0, 3).map((e) => `${e.subject} — ${e.snippet}`),
      usedLocalFallback: false
    };
  }

  const highlights = input.recentEmails
    .slice(0, 4)
    .map((e) => `${e.subject} (${e.fromName}): ${e.snippet}`);

  const summary =
    input.recentEmails.length > 0
      ? `Prep for "${input.eventTitle}": ${input.recentEmails.length} recent thread(s) found with attendees (${input.attendees.slice(0, 3).join(', ')}).`
      : `Prep for "${input.eventTitle}": no recent email history found for listed attendees.`;

  return {
    summary,
    highlights,
    usedLocalFallback: true
  };
}

export async function generateDailyBriefingSummary(
  input: {
    greeting: string;
    meetingsCount: number;
    conflictCount: number;
    nextMeetingTitle?: string;
    nextMeetingTime?: string;
    unreadVipCount: number;
    dueFollowUpCount: number;
    openTasksCount: number;
    highPriorityTasksCount: number;
    vipSubjects: string[];
    taskTitles: string[];
  },
  config: AiRuntimeConfig,
  enhanceWithAi = false,
  fetchImpl: typeof fetch = fetch
): Promise<{ summary: string; usedLocalFallback: boolean }> {
  if (enhanceWithAi) {
    const prompt = [
      `Write a concise 2-sentence proactive executive daily briefing.`,
      `Meetings today: ${input.meetingsCount} (${input.conflictCount} overlaps).`,
      input.nextMeetingTitle ? `Next meeting: ${input.nextMeetingTitle} at ${input.nextMeetingTime}.` : '',
      `Unread VIP emails (${input.unreadVipCount}): ${input.vipSubjects.slice(0, 4).join('; ') || 'none'}.`,
      `Due follow-ups: ${input.dueFollowUpCount}.`,
      `Open tasks (${input.openTasksCount}, ${input.highPriorityTasksCount} high priority): ${input.taskTitles.slice(0, 4).join('; ') || 'none'}.`
    ]
      .filter(Boolean)
      .join('\n');

    const external = await callExternalLlm(prompt, config, fetchImpl);
    if (external) {
      return { summary: external, usedLocalFallback: false };
    }
  }

  const parts: string[] = [];
  if (input.meetingsCount > 0) {
    const conflictNote =
      input.conflictCount > 0
        ? ` including ${input.conflictCount} overlapping conflict${input.conflictCount === 1 ? '' : 's'}`
        : '';
    parts.push(
      `You have ${input.meetingsCount} meeting${input.meetingsCount === 1 ? '' : 's'} today${conflictNote}${
        input.nextMeetingTitle ? ` (next: "${input.nextMeetingTitle}" at ${input.nextMeetingTime})` : ''
      }.`
    );
  } else {
    parts.push('Your calendar is wide open today — great time for deep work.');
  }

  const mailParts: string[] = [];
  if (input.unreadVipCount > 0) {
    mailParts.push(`${input.unreadVipCount} unread VIP email${input.unreadVipCount === 1 ? '' : 's'}`);
  }
  if (input.dueFollowUpCount > 0) {
    mailParts.push(`${input.dueFollowUpCount} due follow-up${input.dueFollowUpCount === 1 ? '' : 's'}`);
  }
  if (input.openTasksCount > 0) {
    mailParts.push(
      `${input.openTasksCount} open task${input.openTasksCount === 1 ? '' : 's'}${
        input.highPriorityTasksCount > 0 ? ` (${input.highPriorityTasksCount} high priority)` : ''
      }`
    );
  }

  if (mailParts.length > 0) {
    parts.push(`Focus items: ${mailParts.join(', ')}.`);
  } else {
    parts.push('Inbox VIPs, follow-ups, and tasks are all caught up.');
  }

  return {
    summary: parts.join(' '),
    usedLocalFallback: true
  };
}
