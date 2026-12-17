import React, { useState } from 'react';
import { createThenAttach, discardStranded, useStranded } from '../../../utils/createThenAttach';
import { useTranslation } from 'react-i18next';
import { Typography, InputAdornment, Stack, FormControlLabel, Switch } from '@mui/material';
import { Plus, Search } from 'lucide-react';
import { GroupCard } from '../../../components/ui/card/GroupCard';
import type { GroupData } from '../../../types/index';
import {
  StyledContainer,
  SearchWrapper,
  StyledSearchField,
  GroupsGrid,
  EmptyStateWrapper,
} from './groupStyle';
import { Button } from '../../../components/ui/button/Button';
import { ConfirmationModal } from '../../../components/common/modal/ConfirmationModal';
import CreateGroups from './Create';
import EditGroups from './Edit';
import Members from './Members';
import ViewGroups from './View';
import { GroupDetailsPage } from './groupDetailsPage';
import { useGroups } from '../../../hooks/useGroups';
import { groupService } from '../../../services/groupService';
import { toDisplayError } from '../../../utils/apiError';
import { notify } from '../../../components/common/notifications';
import { useAuth } from '../../../services/AuthContext';
import type { Group } from '../../../types/group';
import { neutral } from '../../../theme';
import { ErrorState, LoadingState } from '../../../components/common/states';
import { PageHeader } from '../../../components/common/shell';
import { deleteWithRetry, withIdempotency } from '../../../utils/idempotency';

const toGroupData = (g: Group): GroupData => ({
  id: String(g.id),
  title: g.name,
  description: g.description ?? '',
  status: 'active',
  progress: 0,
  studentsCount: g.studentCount,
  trainerCount: g.trainerName ? 1 : 0,
  trainerName: g.trainerName ?? '',
  trainerId: g.trainerId || undefined,
  createdDate: g.startDate,
  isArchived: Boolean(g.isArchived),
});

export const GroupsPage: React.FC = () => {
  const { t } = useTranslation();
  const { role, trainerId } = useAuth();
  // Archived groups are hidden unless asked for.
  const [showArchived, setShowArchived] = useState(false);
  const { groups: apiGroups, loading, error, remove, reload } = useGroups(showArchived);
  // A trainer only ever sees the groups they own (backend already enforces this;
  // this client-side filter mirrors it as defense-in-depth). Admins see all.
  const scopedGroups =
    role === 'Trainer' && trainerId != null
      ? apiGroups.filter((g) => g.trainerId === trainerId)
      : apiGroups;
  const groups = scopedGroups.map(toGroupData);
  const [searchQuery, setSearchQuery] = useState('');

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isViewOpen, setIsViewOpen] = useState(false);
  const [isMembersOpen, setIsMembersOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<GroupData | null>(null);
  const [viewingGroupDetails, setViewingGroupDetails] = useState(false);
  const [detailsGroup, setDetailsGroup] = useState<GroupData | null>(null);

  const [confirmConfig, setConfirmConfig] = useState<{
    open: boolean;
    id: string;
  }>({
    open: false,
    id: '',
  });

  // A group created by the create form whose members could not be added and which
  // could not be removed either; reused on retry (see createThenAttach).
  // Kept across a refresh; cleaned up on load or when leaving the page (see useStranded).
  const strandedGroup = useStranded('group-create', groupService.remove);
  const handleCreate = async (newGroup: {
    title: string;
    description: string;
    trainerId: number;
    studentIds: number[];
  }) => {
    try {
      const details = {
        name: newGroup.title,
        description: newGroup.description,
        trainerId: Number(newGroup.trainerId) || 0,
      };
      // Creating a group and adding its members are two requests. When the members
      // are refused (for example a deactivated student), the new, still-empty group
      // is removed so the dialog can be corrected and submitted again; if that
      // removal fails, the retry reuses the group instead of creating a duplicate.
      await createThenAttach(strandedGroup, {
        // Retry-safe: after an unanswered attempt the same key returns the original group.
        create: async () =>
          (await withIdempotency('group-create', (key) => groupService.create(details, key), { onAlreadySaved: () => void reload() })).groupId,
        update: (id) => groupService.update(id, { ...details, trainerId: details.trainerId || undefined }),
        attach: async (id) => {
          if (newGroup.studentIds?.length) await groupService.addStudents(id, newGroup.studentIds);
        },
        remove: groupService.remove,
      });
    } catch (err) {
      throw toDisplayError(err, t('group.errors.createFailed', 'Failed to create group'));
    }
    // Saved. A failed refresh must not report the save as failed (a retry would duplicate it).
    notify.success(t('group.notify.created'));
    void reload();
  };

  const handleUpdate = async (updatedGroup: GroupData & { studentIds: number[]; trainerId?: number }) => {
    const id = Number(updatedGroup.id);
    try {
      await groupService.update(id, {
        name: updatedGroup.title,
        description: updatedGroup.description,
        trainerId: updatedGroup.trainerId || undefined,
      });
      const current = await groupService.getStudents(id);
      const currentIds = current.map((s) => s.studentId);
      const selected: number[] = updatedGroup.studentIds ?? [];
      const toAdd = selected.filter((x) => !currentIds.includes(x));
      const toRemove = currentIds.filter((x) => !selected.includes(x));
      if (toAdd.length) await groupService.addStudents(id, toAdd);
      await Promise.all(toRemove.map((x) => groupService.removeStudent(id, x)));
    } catch (err) {
      // Partly applied changes (e.g. details saved, a member refused) show up after the refresh;
      // submitting again re-applies only what is still different.
      void reload();
      throw toDisplayError(err, t('group.errors.updateFailed', 'Failed to update group'));
    }
    notify.success(t('group.notify.updated'));
    void reload();
  };

  const handleDeleteClick = (id: string) => {
    setConfirmConfig({ open: true, id });
  };

  const handleConfirmDelete = async () => {
    const id = confirmConfig.id;
    let outcome: 'deleted' | 'alreadyDeleted';
    try {
      outcome = await deleteWithRetry('group', id, () => remove(Number(id)));
    } catch (err) {
      throw toDisplayError(err, t('group.errors.deleteFailed', 'Failed to delete group'));
    }
    if (outcome === 'alreadyDeleted') {
      notify.info(t('operation.alreadyDeleted'));
      void reload();
      return;
    }
    notify.success(t('group.notify.deleted'));
  };

  const [archiveId, setArchiveId] = useState<string | null>(null);

  // Archiving keeps the group and everything in it; it becomes read-only.
  const handleConfirmArchive = async () => {
    if (archiveId == null) return;
    try {
      await groupService.archive(Number(archiveId));
    } catch (err) {
      throw toDisplayError(err, t('group.archive.failed'));
    }
    notify.success(t('group.notify.archived'));
    void reload();
  };

  const handleViewGroupDetails = (id: string) => {
    const group = groups.find(g => g.id === id);
    if (group) {
      setDetailsGroup(group);
      setViewingGroupDetails(true);
    }
  };

  const handleBackFromDetails = () => {
    setViewingGroupDetails(false);
    setDetailsGroup(null);
  };

  const filteredGroups = groups.filter(
    (group) =>
      group.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      group.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (viewingGroupDetails && detailsGroup) {
    return (
      <GroupDetailsPage 
        group={detailsGroup} 
        onBack={handleBackFromDetails}
      />
    );
  }

  return (
    <StyledContainer>
      <PageHeader
        title={t('group.list.title')}
        subtitle={t('group.list.subtitle')}
      />

      <SearchWrapper sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
        <StyledSearchField
          size="small"
          placeholder={t('group.list.searchPlaceholder')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          sx={{ width: { xs: '100%', sm: 400 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={18} color={neutral[400]} />
                </InputAdornment>
              ),
            },
          }}
        />

        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <FormControlLabel
            control={
              <Switch
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                size="small"
              />
            }
            label={t('group.archive.showArchived')}
          />
          <Button 
            variantType="default" 
            onClick={() => setIsCreateOpen(true)}
            startIcon={<Plus size={18} />}
          >
            {t('group.list.createGroup')}
          </Button>
        </Stack>
      </SearchWrapper>

      {loading ? (
        <LoadingState />
      ) : error ? (
        // Loading the list failed: nothing to show, so say so in place, with a retry.
        <ErrorState
          message={error}
          action={
            <Button variantType="ghost" type="button" onClick={() => void reload()}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : filteredGroups.length === 0 ? (
        <EmptyStateWrapper>
          <Typography variant="body1" sx={{ color: neutral[400], fontWeight: 600 }}>
            {t('group.list.emptyState')}
          </Typography>
        </EmptyStateWrapper>
      ) : (
        <GroupsGrid>
          {filteredGroups.map((group) => (
            <GroupCard
              key={group.id}
              group={group}
              onView={(id) => {
                handleViewGroupDetails(id);
              }}
              onEdit={(g) => {
                setSelectedGroup(g);
                setIsEditOpen(true);
              }}
              onMembers={(g) => {
                setSelectedGroup(g);
                setIsMembersOpen(true);
              }}
              onDelete={handleDeleteClick}
              onArchive={(id) => setArchiveId(id)}
            />
          ))}
        </GroupsGrid>
      )}

      <CreateGroups 
        open={isCreateOpen}
        onClose={() => {
          setIsCreateOpen(false);
          discardStranded(strandedGroup, groupService.remove);
        }}
        onSave={handleCreate} 
      />

      <EditGroups 
        open={isEditOpen} 
        onClose={() => {
            setIsEditOpen(false);
            setSelectedGroup(null);
        }} 
        group={selectedGroup}
        onSave={handleUpdate} 
      />

      <ViewGroups 
        open={isViewOpen} 
        onClose={() => {
            setIsViewOpen(false);
            setSelectedGroup(null);
        }} 
        group={selectedGroup}
      />

      <Members
        open={isMembersOpen}
        onClose={() => {
            setIsMembersOpen(false);
            setSelectedGroup(null);
        }}
        group={selectedGroup}
        onMembersChanged={reload}
      />

      <ConfirmationModal 
        open={confirmConfig.open}
        onClose={() => setConfirmConfig({ open: false, id: '' })}
        onConfirm={handleConfirmDelete}
        title={t('group.list.deleteTitle')}
        message={t('group.list.deleteMessage')}
      />

      <ConfirmationModal
        open={archiveId != null}
        onClose={() => setArchiveId(null)}
        onConfirm={handleConfirmArchive}
        title={t('group.archive.confirmTitle')}
        message={t('group.archive.confirmMessage')}
        confirmLabel={t('group.archive.action')}
      />
    </StyledContainer>
  );
};

export default GroupsPage;