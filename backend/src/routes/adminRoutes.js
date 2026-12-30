import { Router } from 'express';
import { body, param } from 'express-validator';
import {
  getStats,
  getAllMessages,
  getMessageById,
  updateMessage,
  deleteMessage,
  deleteViewedMessages,
} from '../controllers/adminController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validate.js';
import { MESSAGE_MAX_LENGTH, NAME_MAX_LENGTH } from '../utils/constants.js';

const router = Router();

// Strictly restricted to the single authenticated admin
router.use(requireAuth);

const validateObjectId = param('id').isString().trim().notEmpty().withMessage('Invalid message ID.');

router.get('/stats', getStats);
router.get('/messages', getAllMessages);
router.delete('/messages/viewed', deleteViewedMessages);
router.get('/messages/:id', validateObjectId, validate, getMessageById);
router.patch(
  '/messages/:id',
  [
    validateObjectId,
    body('messageText')
      .optional()
      .isString()
      .trim()
      .notEmpty()
      .withMessage('Message cannot be empty.')
      .isLength({ max: MESSAGE_MAX_LENGTH })
      .withMessage(`Message cannot exceed ${MESSAGE_MAX_LENGTH} characters.`),
    body('receiverName').optional({ values: 'null' }).isString().isLength({ max: NAME_MAX_LENGTH }),
    body('isSpecial').optional().isBoolean(),
    body('isViewed').optional().isBoolean(),
  ],
  validate,
  updateMessage
);
router.delete('/messages/:id', validateObjectId, validate, deleteMessage);

export default router;
