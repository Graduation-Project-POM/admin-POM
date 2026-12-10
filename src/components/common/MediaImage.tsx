import { useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import { ImageOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { resolveMediaUrl } from '../../utils/media';
import { neutral } from '../../theme';

interface MediaImageProps {
  /** A stored image reference: signed link, relative /media path or upload key. */
  src: string | null | undefined;
  alt: string;
  sx?: SxProps<Theme>;
  /**
   * Called once when the image fails to load, which usually means its signed
   * link (valid ~5 minutes) has expired. The owner re-fetches its data and
   * passes the fresh link back in `src`; a second failure shows the placeholder.
   */
  onExpired?: () => void;
  /** Wraps the image in a link that opens it full size in a new tab. */
  openFullSize?: boolean;
}

/** An image from the API's media storage, with a placeholder when it is missing or broken. */
export const MediaImage = ({ src, alt, sx, onExpired, openFullSize = false }: MediaImageProps) => {
  const { t } = useTranslation();
  const url = resolveMediaUrl(src);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const expiredReported = useRef(false);

  if (!url || failedUrl === url) {
    return (
      <Box
        role="img"
        aria-label={alt}
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 1,
          py: 4,
          px: 2,
          color: neutral[400],
          bgcolor: neutral[50],
          borderRadius: '8px',
        }}
      >
        <ImageOff size={28} />
        <Typography variant="caption" sx={{ color: neutral[500], fontWeight: 600 }}>
          {t('integrationProblem.media.unavailable')}
        </Typography>
      </Box>
    );
  }

  const handleError = () => {
    setFailedUrl(url);
    if (onExpired && !expiredReported.current) {
      expiredReported.current = true;
      onExpired();
    }
  };

  const image = <Box component="img" src={url} alt={alt} onError={handleError} sx={sx} />;

  return openFullSize ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {image}
    </a>
  ) : (
    image
  );
};

export default MediaImage;
