import {
  countPublicUnviewed,
  createMessage,
  existsBySubmissionToken,
  findPublicUnviewed,
} from '../store/messageStore.js';
import { MESSAGE_MAX_LENGTH, NAME_MAX_LENGTH } from '../utils/constants.js';
import {
  analyzeSafety,
  sanitizeSingleLine,
  serializePublicMessage,
  stripDangerousMarkup,
} from '../utils/sanitize.js';
import { shuffleArray } from '../utils/shuffle.js';

export async function submitMessage(req, res, next) {
  try {
    const rawMessage = req.body.messageText;
    const isAnonymous = req.body.isAnonymous !== false;
    const rawSender = req.body.senderName;
    const rawReceiver = req.body.receiverName;
    const rawCategory = req.body.category;
    const rawToken = req.body.submissionToken;

    const messageText = stripDangerousMarkup(rawMessage);
    if (!messageText) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a message before submitting.',
      });
    }
    if (messageText.length > MESSAGE_MAX_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Message cannot exceed ${MESSAGE_MAX_LENGTH} characters.`,
      });
    }

    const category = rawCategory ? sanitizeSingleLine(rawCategory).slice(0, 40) : 'Secret';
    const receiverName = rawReceiver ? sanitizeSingleLine(rawReceiver).slice(0, NAME_MAX_LENGTH) : '';
    const senderName = isAnonymous
      ? null
      : (rawSender ? sanitizeSingleLine(rawSender).slice(0, NAME_MAX_LENGTH) : null) || null;

    let submissionToken;
    if (typeof rawToken === 'string' && /^[a-zA-Z0-9_-]{12,80}$/.test(rawToken.trim())) {
      submissionToken = rawToken.trim();
      if (existsBySubmissionToken(submissionToken)) {
        return res.status(409).json({
          success: false,
          code: 'DUPLICATE_SUBMISSION',
          message: 'Your secret has already safely entered the box.',
        });
      }
    }

    const combinedForSafety = [messageText, receiverName, senderName || ''].join(' ');
    const { flagged, flagReasons } = analyzeSafety(combinedForSafety);

    const created = await createMessage({
      messageText,
      category: category || 'Secret',
      receiverName: receiverName || null,
      senderName: isAnonymous ? null : senderName,
      isAnonymous,
      flagged,
      flagReasons,
      ...(submissionToken ? { submissionToken } : {}),
    });

    return res.status(201).json({
      success: true,
      message: 'Your secret has safely entered the box! 💌',
      data: {
        id: String(created._id),
        createdAt: created.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAllPublicMessages(_req, res, next) {
  try {
    const docs = findPublicUnviewed();
    const messages = docs.map(serializePublicMessage);

    return res.json({
      success: true,
      count: messages.length,
      data: messages,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getShuffledPublicMessages(_req, res, next) {
  try {
    const docs = findPublicUnviewed();
    const messages = shuffleArray(docs.map(serializePublicMessage));

    return res.json({
      success: true,
      count: messages.length,
      data: messages,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getRandomPublicMessage(req, res, next) {
  try {
    const excludeParam = typeof req.query.exclude === 'string' ? req.query.exclude : '';
    const excludeIds = excludeParam
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^[a-zA-Z0-9_-]{8,64}$/.test(s));

    const docs = findPublicUnviewed();

    if (docs.length === 0) {
      return res.json({ success: true, data: null });
    }

    const unshown = excludeIds.length
      ? docs.filter((doc) => !excludeIds.includes(String(doc._id)))
      : docs;
    const pool = unshown.length > 0 ? unshown : docs;
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    return res.json({
      success: true,
      data: serializePublicMessage(chosen),
      remainingCount: unshown.length > 0 ? unshown.length - 1 : 0,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getPublicCount(_req, res, next) {
  try {
    const count = countPublicUnviewed();
    return res.json({ success: true, count });
  } catch (err) {
    return next(err);
  }
}
