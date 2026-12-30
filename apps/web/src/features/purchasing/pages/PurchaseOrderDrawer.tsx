import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { usePurchasingService } from '../hooks/use-purchasing';
import { PurchaseOrderFormPage } from './PurchaseOrderFormPage';
import { Drawer } from '../../../components/ui';

/**
 * Route-based drawer wrapper for PurchaseOrderFormPage.
 * 
 * When the form is opened with ?modal=true in the URL, it renders as a
 * slide-over drawer panel. When opened without this param, it renders as
 * a normal full-page form.
 * 
 * This approach preserves the entire existing PurchaseOrderFormPage implementation
 * while providing a drawer experience when triggered from the Purchasing Overview page.
 */
export function PurchaseOrderDrawer() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { orderId } = useParams<{ orderId: string }>();
  const ctx = usePurchasingService();
  
  // Check if we're in drawer mode via URL param
  const searchParams = new URLSearchParams(location.search);
  const isDrawer = searchParams.get('modal') === 'true';
  const isEdit = Boolean(orderId);
  
  const onCloseRef = useRef<(() => void) | null>(null);

  // Set up close handler that navigates back when in drawer mode
  useEffect(() => {
    if (isDrawer) {
      onCloseRef.current = () => {
        navigate(-1);
      };
    }
  }, [isDrawer, navigate]);

  if (!isDrawer) {
    // Render as normal full-page form
    return <PurchaseOrderFormPage />;
  }

  // Render as drawer
  return (
    <Drawer
      open
      size="lg"
      onClose={() => onCloseRef.current?.()}
      title={isEdit ? t('purchasing.form.editTitle') : t('purchasing.form.createTitle')}
      description={isEdit ? '' : t('purchasing.form.createSubtitle')}
      preventClose={false}
    >
      <PurchaseOrderFormPage onClose={() => onCloseRef.current?.()} />
    </Drawer>
  );
}
