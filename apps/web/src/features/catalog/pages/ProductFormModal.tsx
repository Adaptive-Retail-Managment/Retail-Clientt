import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { getCatalogService } from '../../../lib/service-factories';
import { ProductFormPage } from './ProductFormPage';
import { Dialog } from '../../../components/ui';

/**
 * Route-based modal wrapper for ProductFormPage.
 * 
 * When the form is opened with ?modal=true in the URL, it renders as a large
 * modal overlay with the underlying page visible behind it. When opened without
 * this param, it renders as a normal full-page form.
 * 
 * This approach preserves the entire existing ProductFormPage implementation
 * while providing a modal experience when triggered from list pages.
 */
export function ProductFormModal() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { productId } = useParams<{ productId: string }>();
  const service = getCatalogService();
  
  // Check if we're in modal mode via URL param
  const searchParams = new URLSearchParams(location.search);
  const isModal = searchParams.get('modal') === 'true';
  const isEdit = Boolean(productId);
  
  const onCloseRef = useRef<(() => void) | null>(null);
  /** True while the form is submitting — blocks Escape/backdrop close. */
  const [busy, setBusy] = useState(false);

  // Set up close handler that navigates back when in modal mode
  useEffect(() => {
    if (isModal) {
      onCloseRef.current = () => {
        navigate(-1);
      };
    }
  }, [isModal, navigate]);

  if (!isModal) {
    // Render as normal full-page form
    return <ProductFormPage service={service} />;
  }

  // Render as modal overlay
  return (
    <Dialog
      open
      size="xl"
      onClose={() => onCloseRef.current?.()}
      preventClose={busy}
      title={isEdit ? t('catalog.form.editTitle') : t('catalog.form.createTitle')}
      description={isEdit ? '' : t('catalog.form.createSubtitle')}
      // No footer - ProductFormPage has its own action buttons
    >
      <ProductFormPage
        service={service}
        onClose={() => onCloseRef.current?.()}
        onBusyChange={setBusy}
      />
    </Dialog>
  );
}
