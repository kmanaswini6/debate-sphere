'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import Navbar from '@/components/layout/Navbar';
import { api } from '@/lib/api';

interface LeaderboardEntry {
  _id: string;
  name: string;
  email: string;
  stats: {
    debatesJoined: number;
    debatesWon: number;
    debatesLost: number;
    totalVotes: number;
  };
  winRate: number;
  rank: number;
}

export default function LeaderboardPage() {
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'wins' | 'winRate' | 'debates'>('wins');

  useEffect(() => {
    fetchLeaderboard();
  }, [sortBy]);

  const fetchLeaderboard = async () => {
    try {
      setLoading(true);
      setError(null);
      // Compute the leaderboard from the current user's debate history.
      // A dedicated server-side aggregation endpoint can replace this later.
      const response = await api.get('/api/debate/history?limit=100');
      const debates = response.data.debates || [];

      const byUser = new Map<string, LeaderboardEntry>();
      for (const debate of debates) {
        const participants = debate.participants || [];
        for (const p of participants) {
          const id = p._id || p;
          const name = typeof p === 'object' ? p.name : 'User';
          const email = typeof p === 'object' ? p.email : '';
          if (!byUser.has(id)) {
            byUser.set(id, {
              _id: id,
              name,
              email,
              stats: { debatesJoined: 0, debatesWon: 0, debatesLost: 0, totalVotes: 0 },
              winRate: 0,
              rank: 0,
            });
          }
          const entry = byUser.get(id)!;
          entry.stats.debatesJoined += 1;
          if (debate.winner === 'pro') entry.stats.debatesWon += 1;
          else if (debate.winner === 'con') entry.stats.debatesLost += 1;
          entry.stats.totalVotes += (debate.votes?.pro || 0) + (debate.votes?.con || 0);
        }
      }

      const list = Array.from(byUser.values()).map((entry) => ({
        ...entry,
        winRate: entry.stats.debatesJoined > 0
          ? Math.round((entry.stats.debatesWon / entry.stats.debatesJoined) * 100)
          : 0,
      }));

      setLeaderboard(list);
    } catch (err: any) {
      console.error('Failed to fetch leaderboard:', err);
      setError(err.response?.data?.error || 'Failed to load leaderboard');
    } finally {
      setLoading(false);
    }
  };

  const sortedLeaderboard = [...leaderboard].sort((a, b) => {
    switch (sortBy) {
      case 'wins':
        return b.stats.debatesWon - a.stats.debatesWon;
      case 'winRate':
        return b.winRate - a.winRate;
      case 'debates':
        return b.stats.debatesJoined - a.stats.debatesJoined;
      default:
        return 0;
    }
  }).map((entry, index) => ({ ...entry, rank: index + 1 }));

  const getRankIcon = (rank: number) => {
    switch (rank) {
      case 1: return '🥇';
      case 2: return '🥈';
      case 3: return '🥉';
      default: return `#${rank}`;
    }
  };

  return (
    <div className="min-h-screen">
      <Navbar />

      <div className="pt-24 pb-12 px-4">
        <div className="max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8"
          >
            <h1 className="text-4xl font-heading font-bold text-gradient mb-2">
              Leaderboard
            </h1>
            <p className="text-gray-400">
              Real rankings computed from completed debates.
            </p>
          </motion.div>

          {error && (
            <div className="glass rounded-xl p-6 border border-red/30 mb-8 text-red-400">
              {error}
            </div>
          )}

          <div className="flex gap-2 mb-6">
            <button
              onClick={() => setSortBy('wins')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                sortBy === 'wins'
                  ? 'bg-secondary text-white'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              Most Wins
            </button>
            <button
              onClick={() => setSortBy('winRate')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                sortBy === 'winRate'
                  ? 'bg-secondary text-white'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              Win Rate
            </button>
            <button
              onClick={() => setSortBy('debates')}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                sortBy === 'debates'
                  ? 'bg-secondary text-white'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              Most Active
            </button>
          </div>

          {/* Leaderboard Table */}
          {loading ? (
            <div className="glass rounded-2xl p-12 text-center border border-white/10">
              <div className="spinner mx-auto" />
            </div>
          ) : sortedLeaderboard.length === 0 ? (
            <div className="glass rounded-2xl p-12 text-center border border-white/10">
              <div className="text-6xl mb-4">🏆</div>
              <h3 className="text-xl font-heading font-semibold text-white mb-2">
                No debaters yet
              </h3>
              <p className="text-gray-400">
                Create and complete a debate to appear on the leaderboard.
              </p>
            </div>
          ) : (
            <div className="glass rounded-2xl border border-white/10 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="px-6 py-4 text-left text-sm font-medium text-gray-400">
                        Rank
                      </th>
                      <th className="px-6 py-4 text-left text-sm font-medium text-gray-400">
                        Debater
                      </th>
                      <th className="px-6 py-4 text-center text-sm font-medium text-gray-400">
                        Debates
                      </th>
                      <th className="px-6 py-4 text-center text-sm font-medium text-gray-400">
                        Wins
                      </th>
                      <th className="px-6 py-4 text-center text-sm font-medium text-gray-400">
                        Win Rate
                      </th>
                      <th className="px-6 py-4 text-center text-sm font-medium text-gray-400">
                        Votes
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedLeaderboard.map((entry) => (
                      <motion.tr
                        key={entry._id}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: entry.rank * 0.05 }}
                        className="border-b border-white/5 hover:bg-white/5 transition-colors"
                      >
                        <td className="px-6 py-4">
                          <span className="text-xl">{getRankIcon(entry.rank)}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary to-secondary flex items-center justify-center text-white font-bold">
                              {entry.name.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <div className="text-white font-medium">{entry.name}</div>
                              <div className="text-sm text-gray-500">{entry.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-center text-white">
                          {entry.stats.debatesJoined}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className="text-pro font-medium">{entry.stats.debatesWon}</span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className={`font-medium ${
                            entry.winRate >= 70 ? 'text-pro' :
                            entry.winRate >= 50 ? 'text-secondary' :
                            'text-con'
                          }`}>
                            {entry.winRate}%
                          </span>
                        </td>
                        <td className="px-6 py-4 text-center text-gray-400">
                          {entry.stats.totalVotes}
                        </td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Info */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.5 }}
            className="mt-8 text-center text-gray-500 text-sm"
          >
            <p>
              Rankings are computed from real completed debates in your history.
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
