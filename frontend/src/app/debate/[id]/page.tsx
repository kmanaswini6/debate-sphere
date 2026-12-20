'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useDebate } from '@/context/DebateContext';
import { debateAPI } from '@/lib/api';
import toast from 'react-hot-toast';
import Navbar from '@/components/layout/Navbar';
import DebateStage from '@/components/debate/DebateStage';
import ArgumentList from '@/components/debate/ArgumentList';
import VotingPanel from '@/components/debate/VotingPanel';
import RoundTimer from '@/components/debate/RoundTimer';
import { ROUND_ORDER, ROUND_LABELS, ROUND_DURATIONS, formatTime } from '@/lib/utils';

export default function DebatePage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, loading: authLoading } = useAuth();
  const {
    currentDebate,
    joinDebate,
    loadDebate,
    leaveDebate,
    isConnected,
    sendMessage,
    requestAIResponse,
    advanceRound,
    submitVote,
    votes,
  } = useDebate();

  const [loading, setLoading] = useState(true);
  const [debateError, setDebateError] = useState<string | null>(null);
  const [argumentText, setArgumentText] = useState('');
  const [submittingArgument, setSubmittingArgument] = useState(false);
  const [requestingAI, setRequestingAI] = useState(false);
  const [submittingVote, setSubmittingVote] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState(false);
  const [selectedWinner, setSelectedWinner] = useState<'pro' | 'con' | 'draw' | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Simplified core: user is always PRO, AI is always CON.
  const USER_SIDE: 'pro' | 'con' = 'pro';
  const AI_SIDE: 'pro' | 'con' = 'con';

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
      return;
    }

    if (params.id && typeof params.id === 'string' && isAuthenticated) {
      setLoading(true);
      setDebateError(null);
      // REST-first load (see DebateContext.loadDebate). On failure show an
      // error with retry instead of hanging on "Loading Debate..." forever.
      loadDebate(params.id).catch((error) => {
        console.error('Failed to load debate:', error);
        setDebateError(error.response?.data?.error || 'Failed to load debate. Is the backend running?');
        setLoading(false);
      });
    }

    return () => {
      leaveDebate();
    };
  }, [params.id, isAuthenticated, authLoading]);

  useEffect(() => {
    if (currentDebate) {
      setLoading(false);
      scrollToBottom();
    }
  }, [currentDebate]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!argumentText.trim() || !currentDebate) return;

    setSubmittingArgument(true);
    try {
      await sendMessage(argumentText.trim(), USER_SIDE);
      setArgumentText('');
      toast.success('Argument submitted!');
    } catch (error: any) {
      console.error('Send message error:', error);
      toast.error(error.response?.data?.error || 'Failed to submit argument');
    } finally {
      setSubmittingArgument(false);
    }
  };

  const handleAIResponse = async () => {
    if (!currentDebate) return;

    setRequestingAI(true);
    try {
      await requestAIResponse(AI_SIDE);
      toast.success('AI rebuttal generated!');
    } catch (error: any) {
      console.error('AI response error:', error);
      toast.error(error.response?.data?.error || 'Failed to get AI response');
    } finally {
      setRequestingAI(false);
    }
  };

  const handleAdvanceRound = async () => {
    if (!currentDebate) return;

    try {
      await advanceRound();
      toast.success('Round advanced!');
    } catch (error: any) {
      console.error('Advance round error:', error);
      toast.error(error.response?.data?.error || 'Failed to advance round');
    }
  };

  const handleVote = async (side: 'pro' | 'con') => {
    try {
      setSubmittingVote(true);
      await submitVote(side);
      toast.success('Vote submitted!');
    } catch (error: any) {
      console.error('Vote error:', error);
      toast.error(error.response?.data?.error || 'Failed to submit vote');
    } finally {
      setSubmittingVote(false);
    }
  };

  const handleCompleteDebate = async () => {
    if (!currentDebate) return;

    setSubmittingStatus(true);
    try {
      await debateAPI.updateStatus(currentDebate._id, {
        status: 'completed',
        winner: selectedWinner!,
      });

      toast.success('Debate completed!');
    } catch (error: any) {
      console.error('Complete debate error:', error);
      toast.error(error.response?.data?.error || error.message || 'Failed to complete debate');
    } finally {
      setSubmittingStatus(false);
    }
  };

  if (debateError && !currentDebate) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="pt-24 flex items-center justify-center">
          <div className="text-center">
            <div className="text-6xl mb-4">⚠️</div>
            <h2 className="text-2xl font-heading font-bold text-white mb-2">
              Couldn&apos;t load this debate
            </h2>
            <p className="text-gray-400 mb-6">{debateError}</p>
            <button
              className="btn-primary px-6 py-3"
              onClick={() => {
                setDebateError(null);
                setLoading(true);
                if (params.id && typeof params.id === 'string') {
                  loadDebate(params.id).catch((error: any) => {
                    console.error('Failed to load debate:', error);
                    setDebateError(error.response?.data?.error || 'Failed to load debate. Is the backend running?');
                    setLoading(false);
                  });
                }
              }}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="spinner" />
      </div>
    );
  }

  if (!currentDebate) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="pt-24 flex items-center justify-center">
          <div className="text-center">
            <div className="text-6xl mb-4">🎤</div>
            <h2 className="text-2xl font-heading font-bold text-white mb-2">
              Loading Debate...
            </h2>
            <p className="text-gray-400">Connecting to the arena</p>
          </div>
        </div>
      </div>
    );
  }

  const currentRoundIndex = ROUND_ORDER.indexOf(currentDebate.currentRound);
  const isDebateActive = currentDebate.status === 'active';
  const isDebateCompleted = currentDebate.status === 'completed';

  return (
    <div className="min-h-screen">
      <Navbar />

      <div className="pt-20 pb-8 px-4">
        <div className="max-w-7xl mx-auto">
          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-6"
          >
            <div className="flex items-center justify-between flex-wrap gap-4">
              <div>
                <h1 className="text-3xl font-heading font-bold text-white mb-2">
                  {currentDebate.topic}
                </h1>
                <div className="flex items-center gap-4 text-sm text-gray-400">
                  <span className="capitalize">User vs AI</span>
                  <span>•</span>
                  <span className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500' : 'bg-gray-500'}`} />
                    {isConnected ? 'Live' : 'Disconnected'}
                  </span>
                  <span>•</span>
                  <span>{currentDebate.participants.length} participants</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className={`px-4 py-2 rounded-full text-sm font-medium ${
                  currentDebate.status === 'active' ? 'bg-pro/20 text-pro' :
                  currentDebate.status === 'completed' ? 'bg-secondary/20 text-secondary' :
                  'bg-gray-500/20 text-gray-400'
                }`}>
                  {currentDebate.status === 'active' ? '🔴 Live' :
                   currentDebate.status === 'completed' ? '✓ Completed' : '⚠ Abandoned'}
                </span>
              </div>
            </div>
          </motion.div>

          <div className="grid lg:grid-cols-4 gap-6">
            {/* Main Debate Area */}
            <div className="lg:col-span-3 space-y-6">
              {/* Round Timer & Indicator */}
              {isDebateActive && (
                <RoundTimer
                  currentRound={currentDebate.currentRound}
                  roundStartTime={currentDebate.roundStartTime}
                  onRoundEnd={handleAdvanceRound}
                />
              )}

              {/* Debate Stage */}
              <DebateStage
                debate={currentDebate}
                selectedSide={USER_SIDE}
                onSideChange={() => {}}
              />

              {/* Arguments */}
              <ArgumentList
                messages={currentDebate.messages}
                currentRound={currentDebate.currentRound}
              />
              <div ref={messagesEndRef} />

              {/* Input Area */}
              {isDebateActive && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="glass rounded-2xl p-6 border border-white/10"
                >
                  <form onSubmit={handleSendMessage} className="space-y-4">
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-sm text-gray-400">You are <span className="text-pro font-bold">PRO</span></span>
                      <span className="text-sm text-gray-400">AI is <span className="text-con font-bold">CON</span></span>
                    </div>

                    <div className="flex gap-3">
                      <textarea
                        value={argumentText}
                        onChange={(e) => setArgumentText(e.target.value)}
                        placeholder={`Enter your PRO argument...`}
                        className="flex-1 px-4 py-3 bg-white/5 border border-primary/20 rounded-lg focus:outline-none focus:border-primary text-text dark:text-white placeholder-gray-500 resize-none"
                        rows={3}
                        required
                      />
                    </div>

                    <div className="flex gap-3">
                      <button
                        type="submit"
                        disabled={submittingArgument}
                        className="btn-primary px-6 py-3 disabled:opacity-50 disabled:cursor-not-allowed btn-pro"
                      >
                        {submittingArgument ? 'Submitting...' : 'Submit PRO Argument'}
                      </button>

                      <button
                        type="button"
                        onClick={handleAIResponse}
                        disabled={requestingAI || !isDebateActive}
                        className="btn-primary px-6 py-3 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {requestingAI ? 'Generating...' : '🤖 Ask AI for Rebuttal'}
                      </button>

                      <button
                        type="button"
                        onClick={handleAdvanceRound}
                        disabled={!isDebateActive}
                        className="btn-primary px-6 py-3 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        Next Round →
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}

              {/* Complete Debate Dialog (triggered by button below) */}
              {isDebateActive && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="glass rounded-2xl p-8 border border-secondary/30"
                >
                  <h3 className="text-xl font-heading font-bold text-white mb-4">
                    Finish Debate
                  </h3>
                  <p className="text-gray-400 mb-4">
                    Select the winner and close the debate. AI-generated feedback will be provided.
                  </p>
                  <div className="flex gap-3 mb-4">
                    <button
                      onClick={() => setSelectedWinner('pro')}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        selectedWinner === 'pro' ? 'bg-pro text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      PRO Wins
                    </button>
                    <button
                      onClick={() => setSelectedWinner('con')}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        selectedWinner === 'con' ? 'bg-con text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      AI Wins
                    </button>
                    <button
                      onClick={() => setSelectedWinner('draw')}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        selectedWinner === 'draw' ? 'bg-secondary text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'
                      }`}
                    >
                      Draw
                    </button>
                  </div>
                  <button
                    onClick={handleCompleteDebate}
                    disabled={!selectedWinner || submittingStatus}
                    className="btn-primary w-full py-3 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {submittingStatus ? 'Completing...' : `Complete Debate (${selectedWinner?.toUpperCase() || 'Select Winner'})`}
                  </button>
                </motion.div>
              )}

              {/* Completed State */}
              {isDebateCompleted && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="glass rounded-2xl p-8 text-center border border-secondary/30"
                >
                  <div className="text-6xl mb-4">🏆</div>
                  <h2 className="text-3xl font-heading font-bold text-gradient mb-4">
                    Debate Completed!
                  </h2>
                  {currentDebate.winner && (
                    <p className="text-xl text-gray-300 mb-4">
                      Winner: <span className={`font-bold ${
                        currentDebate.winner === 'pro' ? 'text-pro' :
                        currentDebate.winner === 'con' ? 'text-con' : 'text-gray-400'
                      }`}>
                        {currentDebate.winner === 'pro' ? 'You (PRO)' : currentDebate.winner === 'con' ? 'AI (CON)' : 'Draw'}
                      </span>
                    </p>
                  )}
                  {currentDebate.feedback && (
                    <div className="glass rounded-xl p-6 border border-white/10 mb-6 text-left">
                      <h4 className="text-lg font-heading font-bold text-white mb-2">Feedback</h4>
                      <p className="text-gray-300 whitespace-pre-wrap">{currentDebate.feedback}</p>
                    </div>
                  )}
                  <p className="text-gray-400">
                    Thank you for participating in this debate.
                  </p>
                </motion.div>
              )}
            </div>

            {/* Sidebar */}
            <div className="space-y-6">
              {/* Voting Panel */}
              <VotingPanel
                votes={votes}
                onVote={handleVote}
                disabled={!isDebateActive || submittingVote}
              />

              {/* Round Info */}
              <div className="glass rounded-xl p-5 border border-white/10">
                <h3 className="text-lg font-heading font-semibold text-white mb-4">
                  Current Round
                </h3>
                <div className="text-2xl font-bold text-secondary mb-2">
                  {ROUND_LABELS[currentDebate.currentRound]}
                </div>
                <p className="text-sm text-gray-400">
                  Round {currentRoundIndex + 1} of {ROUND_ORDER.length}
                </p>
              </div>

              {/* Debate Info */}
              <div className="glass rounded-xl p-5 border border-white/10">
                <h3 className="text-lg font-heading font-semibold text-white mb-4">
                  Debate Info
                </h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-400">Mode</span>
                    <span className="text-white capitalize">User vs AI</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Created</span>
                    <span className="text-white">{new Date(currentDebate.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Arguments</span>
                    <span className="text-white">{currentDebate.messages.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-400">Total Votes</span>
                    <span className="text-white">{votes.pro + votes.con}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
