import "server-only";

import {
  callDeepSeek,
  DeepSeekError,
  type DeepSeekToolDef,
} from "@/lib/deepseek";
import {
  COMPARE_OPS,
  REPORTER_KEYS,
  REPORTERS,
  type CompareOp,
  type Condition,
  type ReporterType,
} from "@/lib/projects/blocks";
import { getLocalTimeParts } from "@/lib/projects/local-time";

const CONDITION_TOOL_NAME = "set_condition_spec";

const CONDITION_TOOL: DeepSeekToolDef = {
  type: "function",
  function: {
    name: CONDITION_TOOL_NAME,
    description:
      "Save the structured meaning of a natural-language If / Repeat until check for a Graize AI agent.",
    parameters: {
      type: "object",
      properties: {
        reporter: {
          type: "string",
          enum: [...REPORTER_KEYS],
          description:
            "The live value to check: calendar_next_title (next event title, text), calendar_todo_count (unfinished to-do count, number), calendar_today_count (plans/todos today, number), notes_count (number of notes, number), note_content (text of a note, needs arg note title), message_last_any (newest DM text), message_last_from (last DM text from a friend, needs arg friend's name), classmates_count (number), clock_time (current local time text), alarms_count (number of alarms).",
        },
        arg: {
          type: "string",
          description:
            "Required only for note_content (note title) or message_last_from (friend's name). Otherwise omit.",
        },
        op: {
          type: "string",
          enum: Object.keys(COMPARE_OPS),
          description:
            "equals, not_equals, contains, greater_than, less_than, is_empty, or is_not_empty. Count comparisons use numeric strings in value.",
        },
        value: {
          type: "string",
          description:
            "Text or number to compare with. Omit for is_empty and is_not_empty.",
        },
        description: {
          type: "string",
          description:
            "A short, kid-friendly explanation of exactly what will be checked, e.g. 'You have at least one unfinished to-do.'",
        },
      },
      required: ["reporter", "op", "description"],
    },
  },
};

function buildConditionPrompt(
  text: string,
  now: Date,
  timeZone?: string | null,
): string {
  const local = getLocalTimeParts(now, timeZone);
  return `You are the condition understander for a kids' AI-agent builder called Graize. Turn the kid's plain-English If / Repeat until check into one structured check by calling ${CONDITION_TOOL_NAME}.

Available live values (reporters):
- calendar_next_title (text): title of the next upcoming Calendar event.
- calendar_todo_count (number): how many unfinished Calendar to-dos the owner has.
- calendar_today_count (number): how many Calendar events/to-dos are today.
- notes_count (number): how many Notes the owner has.
- note_content (text, arg = note title): the Markdown text of a note with that title.
- message_last_any (text): the newest direct-message text in any classmate chat.
- message_last_from (text, arg = friend's name): the last direct-message text from that friend.
- classmates_count (number): how many classmates the owner has.
- clock_time (text): the current local time, e.g. "3:15 PM".
- alarms_count (number): how many alarms are set.

Operators:
- equals, not_equals, contains, greater_than, less_than, is_empty, is_not_empty.
- For number reporters (todo count, today count, notes count, classmates count, alarms count) use greater_than / less_than / equals / not_equals with a numeric value.
- For text reporters use contains / equals / is_empty / is_not_empty (or not_equals).
- For "at least N" use greater_than with N-1 (e.g. at least 1 => greater_than "0"; at least 3 => greater_than "2").
- For "more than N" use greater_than with N.
- For "no unfinished to-dos" / "all done" => calendar_todo_count equals "0".
- For "after 3pm" style checks with the available clock_time text, prefer an explanation in description and the closest usable operator; clock_time is text so contains/equals can match the display time, or use clock_time is_not_empty if only checking a time exists.
- If the check names a specific friend or note title, put it in arg. Otherwise leave arg empty.

Rules:
- Prefer the most useful specific reporter rather than a generic contains on clock_time.
- description must be short, friendly, and state the exact check.
- Never output markdown or extra text; just call the function.

Current local context:
- Date: ${local.dateLabel} (${local.dateKey})
- Time: ${local.timeLabel} (${local.timeKey})
- Timezone: ${local.timeZone} (${local.offsetLabel})

Plain-English check: ${JSON.stringify(text)}`;
}

export type ParsedConditionMeaning = Pick<
  Condition,
  "reporter" | "arg" | "op" | "value" | "description"
>;

export async function parseConditionWithDeepSeek(input: {
  apiKey: string;
  text: string;
  now?: Date;
  timeZone?: string | null;
}): Promise<ParsedConditionMeaning> {
  const now = input.now ?? new Date();
  const message = await callDeepSeek({
    apiKey: input.apiKey,
    messages: [
      {
        role: "system",
        content:
          "You convert kids' plain-English conditions into one strict JSON function call using only the allowed reporters and operators. Follow the examples and semantics exactly.",
      },
      {
        role: "user",
        content: buildConditionPrompt(input.text, now, input.timeZone),
      },
    ],
    tools: [CONDITION_TOOL],
    toolChoice: { type: "function", function: { name: CONDITION_TOOL_NAME } },
    maxTokens: 600,
    temperature: 0,
    timeoutMs: 35_000,
  });

  const toolCall = message.tool_calls?.find(
    (call) => call.function.name === CONDITION_TOOL_NAME,
  );
  let rawArgs: unknown = null;
  if (toolCall) {
    try {
      rawArgs = JSON.parse(toolCall.function.arguments || "{}");
    } catch {
      rawArgs = null;
    }
  } else if (message.content) {
    try {
      rawArgs = JSON.parse(message.content.trim());
    } catch {
      rawArgs = null;
    }
  }

  if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
    throw new DeepSeekError("Condition parser returned no structured tool call", {
      kind: "bad_response",
      userMessage:
        "The AI couldn't understand that check. Try writing it like “I have unfinished to-dos” or “my next event starts with Math”.",
    });
  }

  const record = rawArgs as Record<string, unknown>;
  const reporter =
    typeof record.reporter === "string" &&
    (REPORTER_KEYS as readonly string[]).includes(record.reporter)
      ? (record.reporter as ReporterType)
      : null;
  const op =
    typeof record.op === "string" && record.op in COMPARE_OPS
      ? (record.op as CompareOp)
      : null;

  if (!reporter || !op) {
    throw new DeepSeekError("Condition parser returned an invalid check", {
      kind: "bad_response",
      userMessage:
        "The AI couldn't map that check to Calendar, Notes, Messages, or Clock. Try rephrasing it.",
    });
  }

  const meta = REPORTERS[reporter];
  let arg = typeof record.arg === "string" ? record.arg.trim().slice(0, 80) : "";
  if (!meta.needsArg) arg = "";
  if (meta.needsArg && !arg) {
    throw new DeepSeekError("Condition parser omitted required arg", {
      kind: "bad_response",
      userMessage: `That check needs a ${meta.argPlaceholder ?? "detail"} (like a friend's name or note title).`,
    });
  }

  const opMeta = COMPARE_OPS[op];
  let value = typeof record.value === "string" ? record.value.trim().slice(0, 200) : "";
  if (!opMeta.needsValue) value = "";
  if (opMeta.needsValue && !value) {
    throw new DeepSeekError("Condition parser omitted required value", {
      kind: "bad_response",
      userMessage: "That check needs something to compare with. Try adding a number or word.",
    });
  }

  const description =
    typeof record.description === "string" && record.description.trim()
      ? record.description.trim().slice(0, 400)
      : "The check is understood.";

  return {
    reporter,
    arg,
    op,
    value,
    description,
  };
}
