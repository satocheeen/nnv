import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import RootLayout from './app/layout';
import Home from './app/page';
import Welcome from './app/welcome/page';
import PrivacyPolicyPage from './app/privacy-policy/page';
import TermOfUsePage from './app/terms-of-use/page';
import CallbackPage from './app/callback/page';
import NotFound from './app/not-found';

try {
    localStorage.removeItem('notionOAuths');
} catch {
    // Some browsers block storage access.
}

createRoot(document.getElementById('root')!).render(
    <BrowserRouter>
        <Routes>
            <Route element={<RootLayout />}>
                <Route index element={<Home />} />
                <Route path="welcome" element={<Welcome />} />
                <Route path="privacy-policy" element={<PrivacyPolicyPage />} />
                <Route path="terms-of-use" element={<TermOfUsePage />} />
                <Route path="callback" element={<CallbackPage />} />
                <Route path="*" element={<NotFound />} />
            </Route>
        </Routes>
    </BrowserRouter>
);
