import "server-only";

import {
  callDeepSeek,
  DeepSeekError,
  type DeepSeekToolDef,
} from "@/lib/deepseek";
import {
  normalizeTriggerSpec,
  TRIGGER_KINDS,
  type TriggerSpec,
} from "@/lib/projects/triggers";
import { getLocalTimeParts } from "@/lib/projects/local-time";

const TRIGGER_TOOL_NAME = "set_trigger_spec";

const TRIGGER_TOOL: DeepSeekToolDef = {
  type: "function",
  function: {
    name: TRIGGER_TOOL_NAME,
    description:
      "Save the structured meaning of a natural-language Start when trigger for a Graize AI agent.",
    parameters: {
      type: "object",
      properties: {
        kind: {
          type: "string",
          enum: [...TRIGGER_KINDS],
          description:
            "manual = person presses Run; clock_time = local clock reaches a time; alarm_ring = an existing daily alarm goes off; timer_finished = a countdown timer finishes; direct_message = a classmate sends the owner a private one-to-one DM (use this for any named person sending the owner a message unless the project/group chat is explicitly mentioned); project_message = a message appears in the project group chat (only when the text explicitly mentions the project chat, group chat, or an agent posting in the project); calendar_event_start = a Calendar event begins; task_due = a Calendar to-do is due; unknown = none of these.",
        },
        description: {
          type: "string",
          description:
            "A short, clear, kid-friendly restatement of exactly when this trigger fires, including any filters you extracted.",
        },
        time: {
          type: "string",
          description:
            "24-hour HH:MM local time, e.g. 00:00 for midnight or 19:30 for 7:30 PM. Use for clock_time and alarm_ring.",
        },
        date: {
          type: "string",
          description:
            "YYYY-MM-DD only for a one-time date-based clock trigger. Leave out for repeating triggers.",
        },
        daysOfWeek: {
          type: "array",
          items: { type: "integer" },
          description:
            "Only for repeating clock_time triggers limited to weekdays: 0=Sunday, 1=Monday, … 6=Saturday. Leave empty for every day.",
        },
        durationSeconds: {
          type: "integer",
          description:
            "For timer_finished only: exact countdown duration in seconds (e.g. a 2-minute timer = 120). Omit if any timer duration counts.",
        },
        senderPrefix: {
          type: "string",
          description:
            "For direct_message or project_message: first letter or prefix of the sender's display name, e.g. A for 'a person whose name starts with A'.",
        },
        senderName: {
          type: "string",
          description:
            "For direct_message or project_message: the sender's full name or first name, if the trigger names a specific person.",
        },
        senderUsername: {
          type: "string",
          description:
            "For direct_message or project_message: the sender's Graize username without @, if given.",
        },
        contentContains: {
          type: "string",
          description:
            "Only if the trigger requires the message to contain specific words.",
        },
        titleContains: {
          type: "string",
          description:
            "For calendar_event_start or task_due only: words that must appear in the Calendar item title.",
        },
        alarmLabelContains: {
          type: "string",
          description:
            "For alarm_ring only: words that must appear in the alarm's label.",
        },
        source: {
          type: "string",
          enum: ["any", "owner", "agent"],
          description:
            "For project_message only, and only when the text explicitly talks about the project/group chat: who sent the chat message. Use agent for 'another agent', owner for 'I/the owner post in the project chat', or omit for any sender. Never use owner for a classmate named in a private-message trigger.",
        },
      },
      required: ["kind", "description"],
    },
  },
};

function buildParserPrompt(trigger: string, now: Date, timeZone?: string | null): string {
  const local = getLocalTimeParts(now, timeZone);
  return `You are the trigger understander for a kids' AI-agent builder called Graize. Turn the user's natural-language "Start when" text into one structured trigger by calling ${TRIGGER_TOOL_NAME}.

The app can actually observe ONLY these event kinds:
- manual: the owner presses Run. Use for "when I press Run", "when I press Start", "when I start you".
- clock_time: the local clock reaches a time of day. "the clock strikes midnight" => kind clock_time, time "00:00". "at 7:30 in the morning" => clock_time, time "07:30". Optional daysOfWeek for weekdays; optional date for one-time dates.
- alarm_ring: one of the user's EXISTING daily Clock alarms goes off. "my 7:30 alarm goes off" => alarm_ring, time "07:30". "my wake-up alarm rings" => alarm_ring, alarmLabelContains "wake-up". Do not use for a countdown duration like "a 2-minute alarm".
- timer_finished: a countdown timer finishes. "a 2-minute alarm goes off" or "a 2-minute timer ends" => timer_finished, durationSeconds 120. "when a timer goes off" without a duration => timer_finished with no durationSeconds.
- direct_message: a classmate sends the owner a private one-to-one DM. Use this for ANY wording where a person/user/@username sends or leaves the owner a message, unless the text explicitly says project chat or group chat. Examples: "a person whose name starts with the letter A messages me" => direct_message, senderPrefix "A". "Maya messages me" => direct_message, senderName "Maya". "someone messages me" => direct_message with no sender filter. "When a message is received from the user @arthur (which is Arthur T)" => direct_message, senderName "Arthur T", senderUsername "arthur". "a message arrives from @maya" => direct_message, senderUsername "maya". The named person is the sender, NOT the project owner. Do not require the content of the message unless the text asks for it.
- project_message: a message appears in the project group chat (which has the owner and all agents). Choose this ONLY when the text explicitly mentions the project chat, group chat, project message, or another agent posting in the project. Examples: "another agent messages in the project chat" => project_message, source "agent". "when I post in the project chat" => project_message, source "owner". "when @arthur posts in the project group chat" => project_message with senderUsername "arthur" and no source filter. NEVER choose project_message just because the text names a person or says a message is received from them.
- calendar_event_start: a Calendar event begins. Optional titleContains.
- task_due: a Calendar to-do reaches its due time. Optional titleContains.
- unknown: only if the text truly does not describe any of the above.

Rules:
- Prefer the most specific observable event. Trigger examples: "midnight" is clock_time 00:00, not unknown. "a 2-minute alarm" is timer_finished 120, not alarm_ring.
- If the trigger names a person or @username and does not explicitly say "project chat" or "group chat", it is direct_message. A private DM to the owner is the default meaning of receiving a message from someone.
- Use 24-hour HH:MM for time. Use the user's current local date/time below to resolve words like today, tomorrow, tonight, or weekdays into date/daysOfWeek when needed. For repeating daily events leave date empty.
- description must be a short, friendly restatement a kid can understand, mentioning the filters you extracted.
- Never output markdown or extra text; just call the function.

Current local context:
- Date: ${local.dateLabel} (${local.dateKey})
- Time: ${local.timeLabel} (${local.timeKey})
- Timezone: ${local.timeZone} (${local.offsetLabel})
- Weekday number: ${local.weekday} (0=Sunday)

"Start when" text: ${JSON.stringify(trigger)}`;
}

export async function parseTriggerWithDeepSeek(input: {
  apiKey: string;
  trigger: string;
  now?: Date;
  timeZone?: string | null;
}): Promise<TriggerSpec> {
  const now = input.now ?? new Date();
  const message = await callDeepSeek({
    apiKey: input.apiKey,
    messages: [
      {
        role: "system",
        content:
          "You convert kids' natural-language trigger descriptions into one strict JSON function call. Follow the event kinds and examples exactly.",
      },
      {
        role: "user",
        content: buildParserPrompt(input.trigger, now, input.timeZone),
      },
    ],
    tools: [TRIGGER_TOOL],
    toolChoice: { type: "function", function: { name: TRIGGER_TOOL_NAME } },
    maxTokens: 700,
    temperature: 0,
    timeoutMs: 35_000,
  });

  const toolCall = message.tool_calls?.find(
    (call) => call.function.name === TRIGGER_TOOL_NAME,
  );

  let rawArgs: unknown = null;
  if (toolCall) {
    try {
      rawArgs = JSON.parse(toolCall.function.arguments || "{}");
    } catch {
      rawArgs = null;
    }
  } else if (message.content) {
    // Defensive fallback for the rare case a model answers with plain JSON.
    try {
      rawArgs = JSON.parse(message.content.trim());
    } catch {
      rawArgs = null;
    }
  }

  if (!rawArgs || typeof rawArgs !== "object") {
    throw new DeepSeekError("Trigger parser returned no structured tool call", {
      kind: "bad_response",
      userMessage:
        "The AI couldn't read that trigger. Try naming a clock time, alarm, timer, calendar event, or message.",
    });
  }

  return normalizeTriggerSpec(rawArgs);
}

