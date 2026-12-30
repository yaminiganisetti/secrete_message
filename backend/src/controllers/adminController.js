import {
  deleteMessageById,
  deleteViewedMessagesFromStore,
  findAllAdminMessages,
  findMessageById,
  getMessageStats,
  updateMessageById,
} from '../store/messageStore.js';
import { MESSAGE_MAX_LENGTH, NAME_MAX_LENGTH } from '../utils/constants.js';
import {
  analyzeSafety,
  sanitizeSingleLine,
  serializeAdminMessage,
  stripDangerousMarkup,
} from '../utils/sanitize.js';

export async function getStats(_req, res, next) {
  try {
    const stats = getMessageStats();
    return res.json({
      success: true,
      data: stats,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAllMessages(req, res, next) {
  try {
    const { viewed, flagged, search, sort } = req.query;
    const docs = findAllAdminMessages({ viewed, flagged, search, sort });

    return res.json({
      success: true,
      count: docs.length,
      data: docs.map(serializeAdminMessage),
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMessageById(req, res, next) {
  try {
    const doc = findMessageById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Message not found.' });
    }
    return res.json({
      success: true,
      data: serializeAdminMessage(doc),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateMessage(req, res, next) {
  try {
    const existing = findMessageById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Message not found.' });
    }

    let nextMessageText = existing.messageText;
    if (req.body.messageText !== undefined) {
      const cleaned = stripDangerousMarkup(req.body.messageText);
      if (!cleaned) {
        return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
      }
      if (cleaned.length > MESSAGE_MAX_LENGTH) {
        return res.status(400).json({
          success: false,
          message: `Message cannot exceed ${MESSAGE_MAX_LENGTH} characters.`,
        });
      }
      nextMessageText = cleaned;
    }

    let nextReceiverName = existing.receiverName;
    if (req.body.receiverName !== undefined) {
      const cleanedReceiver = req.body.receiverName
        ? sanitizeSingleLine(req.body.receiverName).slice(0, NAME_MAX_LENGTH)
        : '';
      nextReceiverName = cleanedReceiver || null;
    }

    const nextIsSpecial =
      req.body.isSpecial !== undefined ? Boolean(req.body.isSpecial) : Boolean(existing.isSpecial);
    const nextIsViewed =
      req.body.isViewed !== undefined ? Boolean(req.body.isViewed) : Boolean(existing.isViewed);

    const combined = [nextMessageText, nextReceiverName || '', existing.senderName || ''].join(' ');
    const { flagged, flagReasons } = analyzeSafety(combined);

    const updated = await updateMessageById(req.params.id, () => ({
      messageText: nextMessageText,
      receiverName: nextReceiverName,
      isSpecial: nextIsSpecial,
      isViewed: nextIsViewed,
      flagged,
      flagReasons,
    }));

    return res.json({
      success: true,
      message: 'Message updated.',
      data: serializeAdminMessage(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteMessage(req, res, next) {
  try {
    const doc = await deleteMessageById(req.params.id);
    if (!doc) {
      return res.status(404).json({ success: false, message: 'Message not found.' });
    }
    return res.json({
      success: true,
      message: 'Message permanently deleted.',
      data: { id: String(doc._id) },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteViewedMessages(_req, res, next) {
  try {
    const deletedCount = await deleteViewedMessagesFromStore();
    return res.json({
      success: true,
      message: `Deleted ${deletedCount} viewed message(s).`,
      deletedCount,
    });
  } catch (err) {
    return next(err);
  }
}
