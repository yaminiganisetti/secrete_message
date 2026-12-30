import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const DATA_FILE = path.join(DATA_DIR, 'messages.json');

let messages = [];

export async function initMessageStore() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    messages = Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn('[STORE] Could not load messages.json, starting empty:', err.message);
    }
    messages = [];
    await persistMessages();
  }
  console.log(`[STORE] Loaded ${messages.length} message(s) (in-memory + JSON file).`);
}

async function persistMessages() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(messages, null, 2), 'utf8');
  } catch (err) {
    console.warn('[STORE] Failed to persist messages.json:', err.message);
  }
}

export function existsBySubmissionToken(submissionToken) {
  return messages.some((m) => m.submissionToken === submissionToken);
}

export async function createMessage(data) {
  const now = new Date().toISOString();
  const doc = {
    _id: crypto.randomUUID(),
    messageText: data.messageText,
    category: data.category || 'Secret',
    receiverName: data.receiverName || null,
    senderName: data.isAnonymous ? null : data.senderName || null,
    isAnonymous: Boolean(data.isAnonymous),
    isSpecial: false,
    isViewed: false,
    flagged: Boolean(data.flagged),
    flagReasons: Array.isArray(data.flagReasons) ? data.flagReasons : [],
    ...(data.submissionToken ? { submissionToken: data.submissionToken } : {}),
    createdAt: now,
    updatedAt: now,
  };

  messages.push(doc);
  await persistMessages();
  return doc;
}

export function findPublicUnviewed() {
  return messages
    .filter((m) => m.isViewed !== true)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
}

export function countPublicUnviewed() {
  return messages.filter((m) => m.isViewed !== true).length;
}

export function getMessageStats() {
  const total = messages.length;
  const viewed = messages.filter((m) => m.isViewed === true).length;
  const flagged = messages.filter((m) => m.flagged === true).length;
  const special = messages.filter((m) => m.isSpecial === true).length;
  return {
    total,
    unviewed: Math.max(0, total - viewed),
    viewed,
    special,
    flagged,
  };
}

export function findAllAdminMessages({ viewed, flagged, search, sort } = {}) {
  let result = [...messages];

  if (viewed === 'true') result = result.filter((m) => m.isViewed === true);
  else if (viewed === 'false') result = result.filter((m) => m.isViewed !== true);

  if (flagged === 'true') result = result.filter((m) => m.flagged === true);
  else if (flagged === 'false') result = result.filter((m) => m.flagged !== true);

  if (typeof search === 'string' && search.trim()) {
    const q = search.trim().slice(0, 100).toLowerCase();
    result = result.filter(
      (m) =>
        (m.messageText && m.messageText.toLowerCase().includes(q)) ||
        (m.receiverName && m.receiverName.toLowerCase().includes(q))
    );
  }

  result.sort((a, b) => {
    const diff = new Date(a.createdAt) - new Date(b.createdAt);
    return sort === 'oldest' ? diff : -diff;
  });

  return result;
}

export function findMessageById(id) {
  return messages.find((m) => m._id === id) || null;
}

export async function updateMessageById(id, updater) {
  const idx = messages.findIndex((m) => m._id === id);
  if (idx === -1) return null;

  const updated = {
    ...messages[idx],
    ...updater(messages[idx]),
    updatedAt: new Date().toISOString(),
  };
  messages[idx] = updated;
  await persistMessages();
  return updated;
}

export async function deleteMessageById(id) {
  const idx = messages.findIndex((m) => m._id === id);
  if (idx === -1) return null;

  const [removed] = messages.splice(idx, 1);
  await persistMessages();
  return removed;
}

export async function deleteViewedMessagesFromStore() {
  const before = messages.length;
  messages = messages.filter((m) => m.isViewed !== true);
  const deletedCount = before - messages.length;
  if (deletedCount > 0) {
    await persistMessages();
  }
  return deletedCount;
}
