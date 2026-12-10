import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

export default function CallbackPage() {
    const [searchParams] = useSearchParams();
    const { t } = useTranslation();

    return <div>{searchParams.has('code') ? t('Getting_Access_Token_Error') : 'Error'}</div>;
}
