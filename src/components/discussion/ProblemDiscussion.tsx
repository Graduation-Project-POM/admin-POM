import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, CircularProgress, Pagination, Paper, Typography } from '@mui/material';
import { MessagesSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage, toDisplayError } from '../../utils/apiError';
import { notify } from '../common/notifications';
import { Button } from '../ui/button/Button';
import {
  addComment,
  deleteComment,
  getDiscussion,
  updateComment,
  type ProblemComment,
} from '../../services/discussionService';
import { CommentComposer } from './CommentComposer';
import { CommentCard } from './CommentCard';
import { neutral } from '../../theme';
import { deleteWithRetry, withIdempotency } from '../../utils/idempotency';

interface ProblemDiscussionProps {
  problemId: number;
}

/** Top-level comments per page; replies always stay with their parent. */
const PAGE_SIZE = 5;


export const ProblemDiscussion = ({ problemId }: ProblemDiscussionProps) => {
  const { t } = useTranslation();
  const [comments, setComments] = useState<ProblemComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setPage(1);
    try {
      setComments(await getDiscussion(problemId));
    } catch (err: unknown) {
      setLoadError(getApiErrorMessage(err, t('discussion.loadError')));
    } finally {
      setLoading(false);
    }
  }, [problemId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const messageCount = useMemo(
    () => comments.reduce((total, c) => total + 1 + c.replies.length, 0),
    [comments],
  );

  const pageCount = Math.max(1, Math.ceil(comments.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedComments = useMemo(
    () => comments.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [comments, currentPage],
  );

  const goToPage = (next: number) => {
    setPage(next);
    document.getElementById('problem-discussion')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Errors are re-thrown so the composer / confirm dialog that started the
  // action shows them (once, as a toast) and keeps what the user typed.
  // The success message is shown here, as soon as the backend confirmed;
  // a failed refresh afterwards is reported separately and never turns the
  // saved message into a "failed" one.
  const run = async (
    action: () => Promise<unknown>,
    fallbackKey: string,
    successKey: string | (() => string | null),
    jumpToLastPage = false,
  ) => {
    try {
      await action();
    } catch (err: unknown) {
      throw toDisplayError(err, t(fallbackKey));
    }
    const key = typeof successKey === 'function' ? successKey() : successKey;
    if (key) notify.success(t(key));
    try {
      const updated = await getDiscussion(problemId);
      setComments(updated);
      // Comments are oldest-first, so a new top-level comment lands on the last page.
      if (jumpToLastPage) setPage(Math.max(1, Math.ceil(updated.length / PAGE_SIZE)));
    } catch (err: unknown) {
      notify.apiError(err, t('discussion.loadError'));
    }
  };

  const handlePost = (body: string, photo: string | null) =>
    run(
      // Retry-safe: an unanswered attempt is retried with the same key (one message, not two).
      () => withIdempotency(`comment:${problemId}:root`, (key) => addComment(problemId, { body: body || undefined, photoFileKey: photo ?? undefined }, key)),
      'discussion.postError',
      'discussion.notify.posted',
      true,
    );

  const handleReply = (parentId: number, body: string, photo: string | null) =>
    run(
      () =>
        withIdempotency(`comment:${problemId}:${parentId}`, (key) => addComment(problemId, {
          body: body || undefined,
          photoFileKey: photo ?? undefined,
          parentCommentId: parentId,
        }, key)),
      'discussion.postError',
      'discussion.notify.replied',
    );

  const handleEdit = (commentId: number, body: string, photo: string | null) =>
    run(
      () => updateComment(commentId, { body: body || undefined, photoFileKey: photo ?? undefined }),
      'discussion.editError',
      'discussion.notify.edited',
    );

  const handleDelete = (commentId: number) => {
    let alreadyDeleted = false;
    return run(
      async () => {
        // A retry of an unanswered deletion that finds the message gone counts as done.
        alreadyDeleted = (await deleteWithRetry('comment', commentId, () => deleteComment(commentId))) === 'alreadyDeleted';
        if (alreadyDeleted) notify.info(t('operation.alreadyDeleted'));
      },
      'discussion.deleteError',
      () => (alreadyDeleted ? null : 'discussion.notify.deleted'),
    );
  };

  return (
    <Box id="problem-discussion" sx={{ mt: 5, scrollMarginTop: 80 }}>
      <Typography
        variant="h5"
        sx={{ fontWeight: 800, color: '#1e293b', mb: 1, display: 'flex', alignItems: 'center', gap: 1.5 }}
      >
        <MessagesSquare size={24} color="#8B1D23" />
        {t('discussion.title', { count: messageCount })}
      </Typography>
      <Typography variant="body2" sx={{ color: '#64748b', mb: 3 }}>
        {t('discussion.subtitle')}
      </Typography>

      <Paper
        elevation={0}
        sx={{ p: 2.5, borderRadius: '16px', border: `1px solid ${neutral[200]}`, bgcolor: '#f8fafc', mb: 3 }}
      >
        <CommentComposer
          placeholder={t('discussion.placeholder')}
          submitLabel={t('discussion.post')}
          onSubmit={handlePost}
        />
      </Paper>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress size={28} sx={{ color: '#8B1D23' }} />
        </Box>
      ) : loadError ? (
        <Alert
          severity="error"
          sx={{ borderRadius: '12px' }}
          action={
            <Button variantType="ghost" type="button" onClick={() => void load()}>
              {t('common.retry')}
            </Button>
          }
        >
          {loadError}
        </Alert>
      ) : comments.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            p: 5,
            borderRadius: '16px',
            border: `1px dashed ${neutral[200]}`,
            textAlign: 'center',
            color: '#64748b',
          }}
        >
          <Typography sx={{ fontWeight: 700, color: '#1e293b', mb: 0.5 }}>
            {t('discussion.empty')}
          </Typography>
          <Typography variant="body2">{t('discussion.emptyHint')}</Typography>
        </Paper>
      ) : (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {pagedComments.map((comment) => (
            <CommentCard
              key={comment.id}
              comment={comment}
              onReply={handleReply}
              onEdit={handleEdit}
              onDelete={handleDelete}
            />
          ))}
          {pageCount > 1 && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1 }}>
              <Pagination
                count={pageCount}
                page={currentPage}
                onChange={(_, value) => goToPage(value)}
                shape="rounded"
                sx={{
                  '& .MuiPaginationItem-root.Mui-selected': {
                    bgcolor: '#8B1D23',
                    color: '#fff',
                    '&:hover': { bgcolor: '#6f171c' },
                  },
                }}
              />
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
};

export default ProblemDiscussion;
