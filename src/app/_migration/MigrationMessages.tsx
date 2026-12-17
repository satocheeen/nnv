import { useState } from 'react';
import { Button, Card, Modal, ProgressBar, Spinner, Toast, ToastContainer } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import type { useLegacyMigration } from './useLegacyMigration';
import styles from '../page.module.scss';

type Props = { migration: ReturnType<typeof useLegacyMigration> };

export default function MigrationMessages({ migration }: Props) {
    const { t } = useTranslation();
    const { running, progress, report, dismissed, dismiss, retry, authorize } = migration;
    const [closedToast, setClosedToast] = useState<typeof report>();
    const { pending, canAuthorize, issues, completed, limitExceeded } = report;
    const needsAttention = pending > 0 || issues.length > 0;
    const canRetry = (!canAuthorize && !issues.length) || issues.some(({ kind }) =>
        kind !== 'invalid' && kind !== 'changed' && kind !== 'authorize');

    return (
        <>
            {running && progress !== undefined &&
                <div className={`d-flex align-items-center justify-content-center p-3 ${styles.MigrationProgress}`}>
                    <Card className="shadow-sm">
                        <Card.Body>
                            <div role="status">
                                <Card.Title as="h1" className="h5">{t('Migration_Progress_Title')}</Card.Title>
                                <p>{t('Migration_Progress_Body')}</p>
                                <p>{t('Migration_Progress_Wait')}</p>
                            </div>
                            {progress ? (
                                <ProgressBar>
                                    <ProgressBar now={Math.floor(100 * progress.checked / progress.steps)}
                                        aria-label={t('Migration_Progress_Title')} />
                                </ProgressBar>
                            ) : (
                                <Spinner animation="border" variant="info" aria-hidden="true" />
                            )}
                        </Card.Body>
                    </Card>
                </div>
            }

            <Modal show={!running && needsAttention && !dismissed} onHide={dismiss} centered
                aria-labelledby="migration-action-title">
                <Modal.Header closeButton closeLabel={t('Close')}>
                    <Modal.Title id="migration-action-title">{t('Migration_Action_Title')}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {pending > 0 && <p>{t('Migration_Pending', { count: pending })}</p>}
                    {canAuthorize && <p>{t('Migration_Reconnect')}</p>}
                    {pending > 0 && !canAuthorize && issues.length === 0 && <p>{t('Migration_Check_Connection')}</p>}
                    {issues.length > 0 && <ul className="mb-0">
                        {issues.map(({ kind, name }, index) => <li key={index}>
                            {name ? `${name} — ` : ''}{t(`Migration_${kind}`)}
                        </li>)}
                    </ul>}
                </Modal.Body>
                <Modal.Footer>
                    {canAuthorize && <Button onClick={() => void authorize()}>{t('Migration_Connect')}</Button>}
                    {canRetry && <Button variant="outline-secondary" onClick={() => void retry()}>{t('Migration_Retry')}</Button>}
                    <Button variant="secondary" onClick={dismiss}>{t('Close')}</Button>
                </Modal.Footer>
            </Modal>

            {!running && (completed || limitExceeded) && closedToast !== report &&
                <ToastContainer position="bottom-end" className={`position-fixed p-3 ${styles.MigrationToast}`}>
                    <Toast autohide delay={6000} onClose={() => setClosedToast(report)}
                        role="status" aria-live="polite">
                        <Toast.Header closeLabel={t('Close')}>
                            <strong className="me-auto">{t(completed ? 'Migration_Complete_Title' : 'Migration_Limit_Title')}</strong>
                        </Toast.Header>
                        <Toast.Body>
                            {completed && <div>{t('Migration_Complete_Body')}</div>}
                            {limitExceeded && <div>{t('Data_Source_Page_Limit')}</div>}
                        </Toast.Body>
                    </Toast>
                </ToastContainer>
            }
        </>
    );
}
