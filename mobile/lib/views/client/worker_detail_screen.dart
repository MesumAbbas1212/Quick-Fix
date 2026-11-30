import 'package:quickfix/views/worker/certifications_screen.dart';
import 'package:quickfix/views/worker/portfolio_screen.dart';
import 'package:quickfix/services/profile_service.dart';
import 'package:quickfix/models/worker_verification.dart';
import 'package:flutter/material.dart';
import 'package:quickfix/core/theme/app_theme.dart';
import 'package:quickfix/core/utils/content_direction.dart';
import 'package:quickfix/core/widgets/job_category_icons.dart';
import 'package:quickfix/core/widgets/completed_job_tile.dart';
import 'package:quickfix/core/widgets/rank_badge.dart';
import 'package:quickfix/core/widgets/review_list_tile.dart';
import 'package:quickfix/core/widgets/user_avatar.dart';
import 'package:quickfix/models/job_model.dart';
import 'package:quickfix/models/review_model.dart';
import 'package:quickfix/models/worker_profile.dart';
import 'package:quickfix/models/worker_rank.dart';
import 'package:quickfix/services/job_service.dart';
import 'package:quickfix/services/review_service.dart';
import 'package:quickfix/services/summary_service.dart';
import 'package:quickfix/services/translation_service.dart';
import 'package:quickfix/views/reports/report_screen.dart';
import 'package:quickfix/views/chat/chat_screen.dart';
import 'package:quickfix/views/client/work_history_screen.dart';
import 'package:quickfix/views/client/worker_reviews_screen.dart';
import 'package:quickfix/views/worker/rank_progress_screen.dart';

/// Full worker profile for clients: info with rank badge, stats, the
/// worker's completed work history, live reviews with translation into
/// the viewer's app language, and a direct chat entry point.
class WorkerDetailScreen extends StatefulWidget {
  final WorkerProfile worker;
  final ProfileService? profileService;
  final String myId;
  final ReviewService? reviewService;
  final TranslationService? translationService;
  final JobService? jobService;
  final SummaryService? summaryService;

  /// Language code the viewer is using the app in. Reviews are translated
  /// into this language when the user taps Translate, and the overall
  /// review summary is written in this language too.
  final String userLanguage;

  const WorkerDetailScreen({
    super.key,
    required this.worker,
    this.profileService,
    required this.myId,
    this.reviewService,
    this.translationService,
    this.jobService,
    this.summaryService,
    this.userLanguage = 'en',
  });

  @override
  State<WorkerDetailScreen> createState() => _WorkerDetailScreenState();
}

class _WorkerDetailScreenState extends State<WorkerDetailScreen> {
  late final ReviewService _reviewService =
      widget.reviewService ?? ReviewService();
  late final TranslationService _translationService =
      widget.translationService ?? TranslationService();
  late final SummaryService _summaryService =
      widget.summaryService ?? SummaryService();

  late final Stream<List<JobModel>>? _rankJobs =
      widget.jobService?.watchCompletedJobsForWorker(widget.worker.uid);

  late final ProfileService _profiles = widget.profileService ?? ProfileService();
  bool _savingBookmark = false;
  late Stream<List<String>> _savedStream = _watchSaved();
  Stream<List<String>> _watchSaved() { try { return _profiles.watchSavedWorkerIds(widget.myId); } catch (error, stack) { return Stream.error(error, stack); } }
  Future<void> _saveBookmark(bool saved) async {
    if (_savingBookmark) return;
    setState(() { _savingBookmark = true; });
    try { await _profiles.setWorkerSaved(uid: widget.myId, workerId: widget.worker.uid, saved: saved); }
    catch (_) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not update this bookmark. Please try again.'))); }
    finally { if (mounted) setState(() { _savingBookmark = false; }); }
  }

  Future<String> _translate(String text) =>
      _translationService.translate(text, widget.userLanguage);

  @override
  Widget build(BuildContext context) {
    final worker = widget.worker;
    return Scaffold(
      backgroundColor: AppTheme.bgLight,
      appBar: AppBar(
        backgroundColor: AppTheme.brandBlue,
        foregroundColor: Colors.white,
        elevation: 0,
        title: const Text(
          'Worker Profile',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        centerTitle: true,
        actions: [
          if (widget.myId != worker.uid) StreamBuilder<List<String>>(stream: _savedStream, builder: (context, snapshot) {
            final saved = snapshot.data?.contains(worker.uid) ?? false;
            return IconButton(key: const Key('worker-bookmark'), tooltip: snapshot.hasError ? 'Retry bookmark status' : saved ? 'Remove saved worker' : 'Save worker',
              onPressed: _savingBookmark ? null : snapshot.hasError ? () => setState(() { _savedStream = _watchSaved(); }) : !snapshot.hasData ? null : () => _saveBookmark(!saved),
              icon: Icon(saved ? Icons.bookmark : Icons.bookmark_border));
          }),
          PopupMenuButton<String>(
            key: const Key('report-menu-button'),
            tooltip: 'More options',
            icon: const Icon(Icons.more_vert, color: Colors.white, size: 20),
            onSelected: (value) {
              if (value == 'report') {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => ReportScreen(
                      myId: widget.myId,
                      reportedId: worker.uid,
                      reportedName: worker.fullName,
                    ),
                  ),
                );
              }
            },
            itemBuilder: (context) => const [
              PopupMenuItem(
                value: 'report',
                child: Text('Report this worker'),
              ),
            ],
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(top: false, child: Padding(padding: const EdgeInsets.all(14), child: _buildChatButton(worker))),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(14),
          children: [
            _buildProfileCard(worker),
            const SizedBox(height: 14),
            _buildStatsCard(worker),
            const SizedBox(height: 14),
            _buildAboutCard(worker),
            if (widget.jobService != null) ...[
              const SizedBox(height: 14),
              _buildWorkHistoryCard(worker),
            ],
            const SizedBox(height: 14),
            _buildSummaryCard(),
            const SizedBox(height: 14),
            _buildReviewsCard(),
            const SizedBox(height: 18),
            OutlinedButton.icon(key: const Key('worker-certificates'), onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CertificationsScreen(workerId: worker.uid, readOnly: true, profileService: widget.profileService))), icon: const Icon(Icons.school_outlined), label: const Text('Self-declared certifications')),
            OutlinedButton.icon(key: const Key('worker-portfolio'), onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PortfolioScreen(workerId: worker.uid,
              readOnly: true, profileService: widget.profileService))), icon: const Icon(Icons.photo_library_outlined), label: const Text('Portfolio — device-local photos')),
          ],
        ),
      ),
    );
  }

  Widget _buildProfileCard(WorkerProfile worker) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: AppTheme.surfaceWhite,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
        border: Border.all(color: AppTheme.borderGray),
      ),
      child: Column(
        children: [
          UserAvatar(
            fullName: worker.fullName,
            avatarUrl: worker.avatarUrl,
            size: 72,
            online: worker.isAvailable,
            borderColor: AppTheme.accentYellow,
          ),
          const SizedBox(height: 12),
          Text(
            worker.fullName,
            textDirection: contentDirection(worker.fullName),
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: AppTheme.textDark,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            worker.isAvailable ? 'Available' : 'Currently Busy',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: worker.isAvailable
                  ? AppTheme.successGreen
                  : AppTheme.textMuted,
            ),
          ),
          const SizedBox(height: 10),
          TextButton(
            key: const Key('rank-progress-entry'),
            style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
            onPressed: () => Navigator.of(context).push(
              MaterialPageRoute(
                builder: (_) => RankProgressScreen(
                  workerUid: worker.uid,
                  jobService: widget.jobService,
                ),
              ),
            ),
            child: _buildRankBadge(worker),
          ),
          if (worker.verification?.status == VerificationStatus.verified) Padding(
            padding: const EdgeInsets.only(top: 10), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              const Icon(Icons.verified_outlined, size: 18, color: AppTheme.brandBlue), const SizedBox(width: 6),
              const Flexible(child: Text('Manually verified', style: TextStyle(fontSize: 12, color: AppTheme.brandBlue))),
            ])),
          const SizedBox(height: 10),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: worker.professions.map((prof) {
              return Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: AppTheme.ctaOrange.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Text(
                  _professionLabel(prof),
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.ctaOrange,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              );
            }).toList(),
          ),
          const SizedBox(height: 8),
          if (worker.languages.isNotEmpty)
            Text(
              'Speaks ${worker.languages.join(', ')}',
              style: const TextStyle(fontSize: 12, color: AppTheme.textMuted),
            ),
        ],
      ),
    );
  }

  /// Rank badge based on jobs completed within the trailing 12 months.
  /// Without a live jobs stream (tests / degraded mode) it falls back to
  /// the worker's lifetime completed-jobs count so a badge is always shown.
  Widget _buildRankBadge(WorkerProfile worker) {
    final jobService = widget.jobService;
    if (jobService == null) {
      final rank = WorkerRank.forCompletedInYear(worker.completedJobs);
      return RankBadge(rank: rank);
    }
    return StreamBuilder<List<JobModel>>(
      stream: _rankJobs,
      builder: (context, snapshot) {
        if (snapshot.hasError || !snapshot.hasData) {
          return Text(
            snapshot.hasError ? 'Rank unavailable' : 'Loading rank…',
            style: const TextStyle(fontSize: 12, color: AppTheme.textMuted),
          );
        }
        final completed = snapshot.data!;
        final inYear = WorkerRank.countCompletedInYear(
          completed.map((job) => job.completedAt ?? job.updatedAt),
          now: DateTime.now(),
        );
        return RankBadge(
          rank: WorkerRank.forCompletedInYear(inYear),
          completedInYear: inYear,
        );
      },
    );
  }

  Widget _buildStatsCard(WorkerProfile worker) {
    final stats = [
      ('Rating', worker.rating.toStringAsFixed(1), Icons.star),
      ('Jobs Done', '${worker.completedJobs}', Icons.work_history),
      ('Reviews', '${worker.reviews}', Icons.reviews_outlined),
    ];
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surfaceWhite,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
        border: Border.all(color: AppTheme.borderGray),
      ),
      child: Row(
        children: stats.map((s) {
          return Expanded(
            child: Column(
              children: [
                Icon(s.$3, color: AppTheme.brandBlue, size: 18),
                const SizedBox(height: 6),
                Text(
                  s.$2,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w800,
                    color: AppTheme.textDark,
                  ),
                ),
                Text(
                  s.$1,
                  style: const TextStyle(
                    fontSize: 12,
                    color: AppTheme.textMuted,
                  ),
                ),
              ],
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _buildAboutCard(WorkerProfile worker) {
    if (worker.about == null || worker.about!.isEmpty) {
      return const SizedBox.shrink();
    }
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surfaceWhite,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTheme.borderGray),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'About',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppTheme.textDark,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            worker.about!,
            style: const TextStyle(fontSize: 12, color: AppTheme.textMuted),
          ),
        ],
      ),
    );
  }

  /// All jobs the worker has completed, live from Firestore.
  Widget _buildWorkHistoryCard(WorkerProfile worker) {
    final jobService = widget.jobService;
    if (jobService == null) return const SizedBox.shrink();
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surfaceWhite,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
        border: Border.all(color: AppTheme.borderGray),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Work History',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppTheme.textDark,
            ),
          ),
          const SizedBox(height: 10),
          StreamBuilder<List<JobModel>>(
            stream: jobService.watchCompletedJobsForWorker(worker.uid),
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return const Text(
                  'Could not load work history.',
                  style: TextStyle(fontSize: 12, color: AppTheme.textMuted),
                );
              }
              if (!snapshot.hasData || snapshot.data!.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'No completed jobs yet',
                    style: TextStyle(fontSize: 12, color: AppTheme.textMuted),
                  ),
                );
              }
              final jobs = snapshot.data!;
              final shown = jobs.take(3).toList();
              return Column(
                children: [
                  ...shown.map((job) => CompletedJobTile(job: job)),
                  if (jobs.length > 3)
                    Align(
                      alignment: Alignment.center,
                      child: TextButton(
                        key: const Key('see-all-jobs-button'),
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => WorkHistoryScreen(
                              workerUid: worker.uid,
                              workerName: worker.fullName,
                              jobService: jobService,
                            ),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'See all ${jobs.length} jobs',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.brandBlue,
                              ),
                            ),
                            const SizedBox(width: 2),
                            const Icon(
                              Icons.chevron_right,
                              size: 16,
                              color: AppTheme.brandBlue,
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  /// ML "Overall summary": all of the worker's reviews distilled into
  /// 1-2 paragraphs, written in the viewer's app language. Hidden when
  /// the worker has no reviews yet.
  Widget _buildSummaryCard() {
    return StreamBuilder<List<Review>>(
      stream: _reviewService.watchReviewsForWorker(widget.worker.uid),
      builder: (context, snapshot) {
        final reviews = snapshot.data ?? const <Review>[];
        if (!snapshot.hasData || reviews.isEmpty) {
          return const SizedBox.shrink();
        }
        return FutureBuilder<List<String>>(
          future: _summaryService.summarize(
            workerName: widget.worker.fullName,
            // The trained model takes the trade as part of its prompt; a worker
            // with no declared profession leaves it out and gets the proxy's
            // extractive summary instead.
            category: widget.worker.professions.isEmpty
                ? null
                : jobCategoryLabel(widget.worker.professions.first),
            reviews: [
              for (final r in reviews)
                (
                  text: r.originalText,
                  lang: r.originalLang,
                  rating: r.rating,
                ),
            ],
            target: widget.userLanguage,
          ),
          builder: (context, summary) {
            final paragraphs = summary.data ?? const <String>[];
            if (summary.hasError || paragraphs.isEmpty) {
              return const SizedBox.shrink();
            }
            return Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(
                color: AppTheme.surfaceWhite,
                borderRadius: BorderRadius.circular(20),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.04),
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ],
                border: Border.all(color: AppTheme.borderGray),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.auto_awesome,
                        size: 15,
                        color: AppTheme.brandBlue,
                      ),
                      const SizedBox(width: 6),
                      const Text(
                        'Overall summary',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.textDark,
                        ),
                      ),
                      const Spacer(),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: AppTheme.brandBlue.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Text(
                          'ML',
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w800,
                            color: AppTheme.brandBlue,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  for (var i = 0; i < paragraphs.length; i++) ...[
                    if (i > 0) const SizedBox(height: 8),
                    Text(
                      paragraphs[i],
                      style: const TextStyle(
                        fontSize: 12,
                        height: 1.55,
                        color: AppTheme.textMuted,
                      ),
                    ),
                  ],
                ],
              ),
            );
          },
        );
      },
    );
  }

  Widget _buildReviewsCard() {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppTheme.surfaceWhite,
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
        border: Border.all(color: AppTheme.borderGray),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Reviews',
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppTheme.textDark,
            ),
          ),
          const SizedBox(height: 10),
          StreamBuilder<List<Review>>(
            stream: _reviewService.watchReviewsForWorker(widget.worker.uid),
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return const Text(
                  'Could not load reviews.',
                  style: TextStyle(fontSize: 12, color: AppTheme.textMuted),
                );
              }
              if (!snapshot.hasData || snapshot.data!.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'No reviews yet',
                    style: TextStyle(fontSize: 12, color: AppTheme.textMuted),
                  ),
                );
              }
              final reviews = snapshot.data!;
              final shown = reviews.take(3).toList();
              return Column(
                children: [
                  ...shown.map((review) => ReviewListTile(
                        review: review,
                        onTranslate: _translate,
                        viewerLanguage: widget.userLanguage,
                      )),
                  if (reviews.length > 3)
                    Align(
                      alignment: Alignment.center,
                      child: TextButton(
                        key: const Key('see-all-reviews-button'),
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => WorkerReviewsScreen(
                              workerUid: widget.worker.uid,
                              workerName: widget.worker.fullName,
                              rating: widget.worker.rating,
                              reviewCount: reviews.length,
                              userLanguage: widget.userLanguage,
                              reviewService: _reviewService,
                              translationService: _translationService,
                            ),
                          ),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'See all ${reviews.length} reviews',
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w700,
                                color: AppTheme.brandBlue,
                              ),
                            ),
                            const SizedBox(width: 2),
                            const Icon(
                              Icons.chevron_right,
                              size: 16,
                              color: AppTheme.brandBlue,
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }

  Widget _buildChatButton(WorkerProfile worker) {
    return SizedBox(
      width: double.infinity,
      height: 48,
      child: ElevatedButton.icon(
        key: const Key('chat-worker-button'),
        onPressed: () => Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => ChatScreen(
              peerName: worker.fullName,
              peerId: worker.uid,
              myId: widget.myId,
            ),
          ),
        ),
        icon: const Icon(Icons.chat_bubble_outline, size: 18),
        label: const Text(
          'Chat with Worker',
          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
        ),
        style: ElevatedButton.styleFrom(
          backgroundColor: AppTheme.brandBlue,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
          ),
        ),
      ),
    );
  }

  String _professionLabel(JobCategory cat) => jobCategoryLabel(cat);
}
