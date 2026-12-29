import { useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { consumeOAuthSession } from '../_util/oauthSession';
import { getNotionSession, oAuthRedirectStateAtom } from '../_util/useApi';

export default function CallbackPage() {
    const { hash } = useLocation();
    const { t } = useTranslation();
    const navigate = useNavigate();
    const setOAuthRedirectState = useSetAtom(oAuthRedirectStateAtom);
    const started = useRef(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        if (started.current) return;
        started.current = true;

        async function finish() {
            const result = new URLSearchParams(hash.slice(1));
            const url = new URL(window.location.href);
            url.hash = '';
            window.history.replaceState(window.history.state, '', url);

            const pending = consumeOAuthSession(result.get('state'));
            if (result.get('result') !== 'success' || !pending) {
                setFailed(true);
                return;
            }

            const session = await getNotionSession();
            if (session.mode !== 'public' || !session.authenticated) {
                setFailed(true);
                return;
            }
            setOAuthRedirectState(pending.resume);
            navigate('/', { replace: true });
        }

        void finish().catch(() => setFailed(true));
    }, [hash, navigate, setOAuthRedirectState]);

    return <div className='p-4' role='status'>{t(failed ? 'Getting_Access_Token_Error' : 'Getting_Access_Token')}{failed && <p><Link to='/'>{t('Back')}</Link></p>}</div>;
}
