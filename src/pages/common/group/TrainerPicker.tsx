import {
  Box,
  Typography,
  Avatar,
  InputAdornment,
  TextField,
  Autocomplete,
  Alert,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { TrainerOption } from '../../../services/trainerService';
import { brand, neutral } from '../../../theme';

const BRAND = brand[500];

const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

interface TrainerPickerProps {
  trainers: TrainerOption[];
  trainerId: number | '';
  onChange: (trainerId: number | '') => void;
  /** Validation message shown under the field. */
  error?: string;
  onBlur?: () => void;
}

// Searchable trainer picker shared by the create and edit group forms. The caller passes
// the choices: active trainers, plus (edit form) the group's current trainer even when
// deactivated, so the current assignment stays visible. A deactivated trainer is labelled
// and cannot be chosen as a new assignment.
export const TrainerPicker = ({ trainers, trainerId, onChange, error, onBlur }: TrainerPickerProps) => {
  const { t } = useTranslation();
  const label = (tr: TrainerOption) =>
    tr.isActive ? tr.name : `${tr.name} (${t('group.create.trainerDeactivated', 'deactivated')})`;
  const current = trainers.find((tr) => tr.id === trainerId) ?? null;
  return (
    <Box>
      <Autocomplete
        // `field-<name>` so a failed submit can move focus here.
        id="field-trainerId"
        size="small"
        options={trainers}
        onBlur={onBlur}
        value={current}
        onChange={(_, value) => onChange(value ? value.id : '')}
        getOptionLabel={label}
        getOptionDisabled={(tr) => !tr.isActive}
        isOptionEqualToValue={(opt, val) => opt.id === val.id}
        noOptionsText={t('group.create.noTrainers', 'No trainers available')}
        renderOption={(props, tr) => {
          const { key, ...rest } = props as typeof props & { key: string };
          return (
            <Box
              component="li"
              key={key}
              {...rest}
              sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1 }}
            >
              <Avatar
                sx={{
                  width: 34,
                  height: 34,
                  bgcolor: '#fef2f2',
                  color: BRAND,
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                {initials(tr.name)}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  noWrap
                  sx={{ fontWeight: 700, fontSize: '14px', color: neutral[800] }}
                >
                  {label(tr)}
                </Typography>
                {tr.specialization && (
                  <Typography noWrap sx={{ fontSize: '12px', color: neutral[400] }}>
                    {tr.specialization}
                  </Typography>
                )}
              </Box>
            </Box>
          );
        }}
        renderInput={(params) => {
          const selected = trainers.find((tr) => tr.id === trainerId) ?? null;
          return (
            <TextField
              {...params}
              label={t('group.create.assignTrainer')}
              placeholder={t('group.create.selectTrainer', 'Select a trainer...')}
              error={!!error}
              helperText={error}
              slotProps={{
                ...params.slotProps,
                input: {
                  ...params.slotProps.input,
                  startAdornment: selected ? (
                    <InputAdornment position="start">
                      <Avatar
                        sx={{
                          width: 26,
                          height: 26,
                          bgcolor: BRAND,
                          color: neutral[0],
                          fontSize: '11px',
                          fontWeight: 700,
                        }}
                      >
                        {initials(selected.name)}
                      </Avatar>
                    </InputAdornment>
                  ) : (
                    params.slotProps.input.startAdornment
                  ),
                },
              }}
            />
          );
        }}
      />
      {current && !current.isActive && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {t(
            'group.create.currentTrainerDeactivated',
            "The current trainer's account is deactivated. You can keep this assignment and edit other details, or reassign the group to an active trainer.",
          )}
        </Alert>
      )}
    </Box>
  );
};
