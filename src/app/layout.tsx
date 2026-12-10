import { Outlet } from 'react-router';
import './_styles/index.scss';
import CcSettingProvider from './CcSettingProvider';
import styles from './layout.module.scss';

export default function RootLayout() {
    return (
        <>
            <CcSettingProvider />
            <Outlet />
            <div className={styles.Footer}>presented by Satocheeen.com</div>
        </>
    );
}
