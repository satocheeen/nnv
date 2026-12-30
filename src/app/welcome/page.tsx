import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './page.module.scss';
import { Button } from 'react-bootstrap';
import MarkdownViewer from '../_components/common/MarkdownViewer';
import { Link, useNavigate } from 'react-router';
import { useAtomCallback } from 'jotai/utils';
import { visitedAtom } from '../_jotai/operation';

export default function Welcome() {
    const navigate = useNavigate();
    const onStart = useAtomCallback(
        useCallback((get, set) => {
            set(visitedAtom, true);
            navigate('/');
        }, [navigate])
    );

    const { t } = useTranslation();

    return (
        <div className={styles.Container}>
            <div className={styles.Header}>
                <h1>Welcome to Knowledge Network Viewer!</h1>
                <div className={styles.ImageArea}>
                    <img src='/knv-img.png' alt="title" />
                </div>
                <Button size="lg" onClick={onStart}>{t('Start')}</Button>
            </div>
            <MarkdownViewer mdfileName='welcome.md' />
            <div className={styles.BottomStartBtn}>
                <Button size="lg" onClick={onStart}>{t('Start')}</Button>
            </div>
            <div className={styles.Footer}>
                <Link to="/privacy-policy">{t('Privacy_Policy')}</Link>
                <Link to="/terms-of-use">{t('Terms_of_Use')}</Link>
            </div>
        </div>
    );
}