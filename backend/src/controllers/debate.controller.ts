import { Response } from 'express';
import { validationResult } from 'express-validator';
import { Debate, DebateRound } from '../models/Debate';
import { User } from '../models/User';
import { groqService, AIPersonality } from '../services/groq.service';
import { getRoomStats } from '../services/socket.service';
import { AuthRequest } from '../middleware/auth.middleware';

const ROUND_ORDER: DebateRound[] = ['opening', 'rebuttal', 'crossfire', 'closing'];

/**
 * Check whether the authenticated user is a participant of the debate.
 */
function isParticipant(debate: any, userId: string): boolean {
  return debate.participants.some((p: any) => p.toString() === userId);
}

/**
 * Create a new debate
 */
export const createDebate = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }

    const { topic, mode, aiPersonality } = req.body;
    const userId = req.user?.userId;

    if (!userId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    // Only user-vs-ai is supported in this simplified core; creator is PRO,
    // AI opponent is CON. Remove mass-assignment of arbitrary user IDs.
    const participants = [userId];
    const aiPersonalityValue = (['logical', 'emotional', 'diplomatic', 'aggressive'].includes(aiPersonality))
      ? aiPersonality as AIPersonality
      : 'logical';

    const debate = await Debate.create({
      topic,
      mode: mode === 'user-vs-ai' ? 'user-vs-ai' : mode,
      participants,
      proSide: [userId],
      conSide: [],
      aiPersonality: aiPersonalityValue,
      currentRound: 'opening',
      roundStartTime: new Date(),
      votes: { pro: 0, con: 0 },
    });

    // Update user stats
    await User.findByIdAndUpdate(userId, {
      $inc: { 'stats.debatesJoined': 1 },
    });

    const populatedDebate = await Debate.findById(debate._id)
      .populate('participants', 'name email')
      .populate('proSide', 'name email')
      .populate('conSide', 'name email');

    res.status(201).json({
      message: 'Debate created successfully',
      debate: populatedDebate,
      aiPersonality: aiPersonalityValue,
    });
  } catch (error) {
    console.error('Create debate error:', error);
    res.status(500).json({ error: 'Failed to create debate' });
  }
};

/**
 * Get user's debate history
 */
export const getDebateHistory = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const userId = req.user?.userId;
    const { page = 1, limit = 10, status, search } = req.query;

    if (!userId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    const query: any = { participants: userId };

    if (status) {
      query.status = status;
    }

    if (search) {
      query.$text = { $search: search as string };
    }

    const debates = await Debate.find(query)
      .sort({ createdAt: -1 })
      .limit(Number(limit))
      .skip((Number(page) - 1) * Number(limit))
      .populate('participants', 'name email')
      .populate('winner');

    const total = await Debate.countDocuments(query);

    res.json({
      debates,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        pages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (error) {
    console.error('Get history error:', error);
    res.status(500).json({ error: 'Failed to get debate history' });
  }
};

/**
 * Get a specific debate by ID (participants only)
 */
export const getDebateById = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }

    const { id } = req.params;
    const userId = req.user?.userId;

    const debate = await Debate.findById(id)
      .populate('participants', 'name email')
      .populate('proSide', 'name email')
      .populate('conSide', 'name email');

    if (!debate) {
      res.status(404).json({ error: 'Debate not found' });
      return;
    }

    if (!userId || !isParticipant(debate, userId)) {
      res.status(403).json({ error: 'Not a participant of this debate' });
      return;
    }

    const roomStats = getRoomStats(id);

    res.json({
      debate,
      roomStats,
    });
  } catch (error) {
    console.error('Get debate error:', error);
    res.status(500).json({ error: 'Failed to get debate' });
  }
};

/**
 * Add an argument to a debate
 */
export const addArgument = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }

    const { id } = req.params;
    const { content, speaker, round } = req.body;
    const userId = req.user?.userId;

    if (!userId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    const debate = await Debate.findById(id);
    if (!debate) {
      res.status(404).json({ error: 'Debate not found' });
      return;
    }

    if (!isParticipant(debate, userId)) {
      res.status(403).json({ error: 'Not a participant of this debate' });
      return;
    }

    if (debate.status !== 'active') {
      res.status(400).json({ error: 'Debate is not active' });
      return;
    }

    // Speaker must match the creator's side: creator is pro, AI is con.
    if (speaker !== 'pro') {
      res.status(403).json({ error: 'You can only submit arguments for your own side' });
      return;
    }

    // Add message
    debate.messages.push({
      speaker,
      content,
      round,
      timestamp: new Date(),
      isAI: false,
    });

    await debate.save();

    const updatedDebate = await Debate.findById(id)
      .populate('participants', 'name email')
      .populate('proSide', 'name email')
      .populate('conSide', 'name email');

    res.json({
      message: 'Argument added successfully',
      debate: updatedDebate,
    });
  } catch (error) {
    console.error('Add argument error:', error);
    res.status(500).json({ error: 'Failed to add argument' });
  }
};

/**
 * Get AI response for a debate
 */
export const getAIResponse = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }

    const { id } = req.params;
    const { personality } = req.body;
    const userId = req.user?.userId;

    if (!userId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    const debate = await Debate.findById(id);
    if (!debate) {
      res.status(404).json({ error: 'Debate not found' });
      return;
    }

    if (!isParticipant(debate, userId)) {
      res.status(403).json({ error: 'Not a participant of this debate' });
      return;
    }

    if (debate.status !== 'active') {
      res.status(400).json({ error: 'Debate is not active' });
      return;
    }

    // AI always argues the opposite side of the creator (creator is PRO).
    const aiSide = 'con';
    const personalityValue = (['logical', 'emotional', 'diplomatic', 'aggressive'].includes(personality))
      ? personality as AIPersonality
      : debate.aiPersonality || 'logical';

    // Build conversation history
    const conversationHistory = debate.messages.map(msg => ({
      role: msg.speaker === 'pro' ? 'assistant' : msg.speaker === 'con' ? 'user' : 'system',
      content: `${msg.speaker.toUpperCase()} (${msg.round}): ${msg.content}`,
    }));

    // Generate AI response
    const response = await groqService.generateResponse({
      topic: debate.topic,
      side: aiSide,
      round: debate.currentRound,
      personality: personalityValue,
      conversationHistory,
    });

    // Add AI message to debate
    debate.messages.push({
      speaker: aiSide,
      content: response,
      round: debate.currentRound,
      timestamp: new Date(),
      isAI: true,
    });

    await debate.save();

    const updatedDebate = await Debate.findById(id)
      .populate('participants', 'name email')
      .populate('proSide', 'name email')
      .populate('conSide', 'name email');

    res.json({
      message: 'AI response generated',
      debate: updatedDebate,
      aiResponse: response,
      side: aiSide,
    });
  } catch (error) {
    console.error('AI response error:', error);
    res.status(500).json({ error: 'Failed to generate AI response' });
  }
};

/**
 * Update debate status (complete/abandon)
 */
export const updateDebateStatus = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }

    const { id } = req.params;
    const { status, winner } = req.body;
    const userId = req.user?.userId;

    if (!userId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    const debate = await Debate.findById(id);
    if (!debate) {
      res.status(404).json({ error: 'Debate not found' });
      return;
    }

    if (!isParticipant(debate, userId)) {
      res.status(403).json({ error: 'Not a participant of this debate' });
      return;
    }

    // Idempotency: do not re-run completion logic twice
    if (debate.status === 'completed' && status === 'completed') {
      res.json({
        message: 'Debate already completed',
        debate: await Debate.findById(id).populate('participants', 'name email'),
      });
      return;
    }

    debate.status = status;
    if (winner) {
      debate.winner = winner;
    }

    // Idempotent stat updates: only increment when newly completed
    if (status === 'completed') {
      if (winner && winner !== 'draw') {
        const winningSide = winner === 'pro' ? debate.proSide : debate.conSide;
        const losingSide = winner === 'pro' ? debate.conSide : debate.proSide;

        for (const participantId of winningSide) {
          await User.findByIdAndUpdate(participantId, {
            $inc: { 'stats.debatesWon': 1 },
          });
        }

        for (const participantId of losingSide) {
          await User.findByIdAndUpdate(participantId, {
            $inc: { 'stats.debatesLost': 1 },
          });
        }
      }

      // Generate meaningful AI feedback for the completed debate
      try {
        const messages = debate.messages.map((msg: any) => ({
          role: msg.speaker,
          content: msg.content,
        }));
        debate.feedback = await groqService.generateFeedback({
          topic: debate.topic,
          winner,
          messages,
        });
      } catch (feedbackError) {
        console.error('Feedback generation failed:', feedbackError);
        debate.feedback = 'Feedback could not be generated.';
      }
    }

    await debate.save();

    res.json({
      message: `Debate ${status}`,
      debate: await Debate.findById(id).populate('participants', 'name email'),
    });
  } catch (error) {
    console.error('Update status error:', error);
    res.status(500).json({ error: 'Failed to update debate status' });
  }
};

/**
 * Advance to next round
 */
export const getNextRound = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      res.status(400).json({ errors: errors.array() });
      return;
    }

    const { id } = req.params;
    const userId = req.user?.userId;

    if (!userId) {
      res.status(401).json({ error: 'User not authenticated' });
      return;
    }

    const debate = await Debate.findById(id);
    if (!debate) {
      res.status(404).json({ error: 'Debate not found' });
      return;
    }

    if (!isParticipant(debate, userId)) {
      res.status(403).json({ error: 'Not a participant of this debate' });
      return;
    }

    if (debate.status !== 'active') {
      res.status(400).json({ error: 'Debate is not active' });
      return;
    }

    const currentRoundIndex = ROUND_ORDER.indexOf(debate.currentRound);

    if (currentRoundIndex >= ROUND_ORDER.length - 1) {
      res.status(400).json({ error: 'Debate is already in the final round' });
      return;
    }

    const nextRound = ROUND_ORDER[currentRoundIndex + 1];
    debate.currentRound = nextRound;
    debate.roundStartTime = new Date();

    // Add moderator message
    debate.messages.push({
      speaker: 'moderator',
      content: `Moving to the ${nextRound} round.`,
      round: nextRound,
      timestamp: new Date(),
      isAI: false,
    });

    await debate.save();

    res.json({
      message: 'Round advanced',
      currentRound: nextRound,
      debate: await Debate.findById(id).populate('participants', 'name email'),
    });
  } catch (error) {
    console.error('Next round error:', error);
    res.status(500).json({ error: 'Failed to advance round' });
  }
};
