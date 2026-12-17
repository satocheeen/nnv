import { Resource } from "i18next";

const resources = {
    en: {
        translation: {
            'Start': 'Start',
            'Privacy_Policy': 'Privacy Policy',
            'Terms_of_Use': 'Terms of Use',

            'Getting_Access_Token': 'Getting Access Token ...',
            'Getting_Access_Token_Error': 'Failed to get Access Token.',
            'OAuth_Workspace_Mismatch': 'Authorize this dataset’s workspace in Settings.',
            'Migration_Progress_Title': 'Updating to the new version',
            'Migration_Progress_Body': 'Your saved data is being transferred as part of the update.',
            'Migration_Progress_Wait': 'Please wait a moment.',
            'Migration_Complete_Title': 'Update complete',
            'Migration_Complete_Body': 'Your saved data has been carried over.',
            'Migration_Action_Title': 'Saved data needs your attention',
            'Migration_Limit_Title': 'Page display limit',
            'Migration_Connect': 'Reconnect to Notion',
            'Migration_Reconnect': 'Reconnect the Notion workspace that contains the saved datasets to continue.',
            'Migration_Check_Connection': 'Check that the workspace for the saved datasets is connected, then retry the migration.',
            'Migration_authorize': 'Could not start the Notion connection. Check your internet connection and try reconnecting.',
            'Migration_Pending_one': '{{count}} saved dataset is waiting to be migrated.',
            'Migration_Pending_other': '{{count}} saved datasets are waiting to be migrated.',
            'Migration_ambiguous': 'The database has multiple data sources. Verify the data-source configuration, then retry when the destination can be identified.',
            'Migration_unavailable': 'A database is unavailable. Grant the integration access and retry.',
            'Migration_invalid': 'The saved data could not be converted. Keep the browser data and contact support.',
            'Migration_storage': 'Browser storage is unavailable or full. Allow site storage or free up space, then retry.',
            'Migration_request': 'Could not contact Notion. Retry after checking your connection and authorization.',
            'Migration_changed': 'The legacy data changed after migration began. Close any tabs running the old version and contact support without clearing the saved data.',
            'Migration_Retry': 'Retry migration',

            'Setting': 'Setting',
            'Next': 'Next',
            'Back': 'Back',
            'Save': 'Save',
            'Close': 'Close',
            'Filter': 'Filter',
            'Keyword': 'Keyword',
            'New': 'New',

            'Property': 'Property',
            'No_Target': 'No Target',

            'Msg_Select_Database': 'Select a data source with a relation property.',
            'Msg_Select_Database_Sup': 'Give the integration access to the databases that contain the related data sources.',
            'Msg_Auth_Database': 'Authorize the Notion',
            'Msg_Select_Relation': 'Select relations.',
            'Msg_Select_UsingProperties': 'Select using properties.  (multi-select or select properies -> filter feature, url properties -> link to the url by context menu.)',
            'Msg_Load_LatestData': 'Get the latest datas.',

            'Style_Setting': 'Style setting',

            'Msg_Select_StyleTarget': 'Select a item you want to change the style.',
            'Msg_Select_Style': 'Select the node style.',

            'Get_Data': 'Get latest data',
            'Loading': '{{name}} loading...',
            'ReLayout': 'Re layout',

            'Open_Notion': 'Open in Notion',
            'Create_Page': 'New {{name}}',
            'Create_Relation': 'Create a relation',
            'Remove_Relation': 'delete the relation',

            'Guide': 'Guide',

            'Guide_NodeClick': 'Right-click or long-tap on a node to open the node\'s menu. ',
            'Guide_CoreClick': 'Right-click or long-tap on empty area to open the creating page menu.',
            'Guide_EdgeClick': 'Right-click or long-tap on a edge to open the edge\'s menu.',

            'Guide_CreateRelation': 'Select the target node to relate.',

            'Data_Source_Page_Limit': 'A data source contains more than 10,000 pages. Up to 10,000 pages are displayed.',
            'Error_GetData': 'Failed to get the datas. Please confirm your databases whether exist and authorized.',
            'Error_GetDbList': 'Failed to get your database info.  Please retry after waiting for a while.',
            'Error_CreatePage': 'Failed to create the page. Please confirm your databases whether exist and authorized.',
            'Error_CreateRelation': 'Failed to create the relation. Please confirm your databases whether exist and authorized.',
            'Error_RemoveRelation': 'Failed to remove the relation. Please confirm your databases whether exist and authorized.',

            'Warn_UrlNotExist': 'The page don\'t have the URL.',
        }
    },
    ja: {
        translation: {
            'Start': '始める',
            'Privacy_Policy': 'プライバシーポリシー',
            'Terms_of_Use': '利用規約',

            'Getting_Access_Token': 'アクセストークン取得中・・・',
            'Getting_Access_Token_Error': 'アクセストークンの取得に失敗しました。',
            'OAuth_Workspace_Mismatch': '設定画面で、このデータセットのワークスペースを認証してください。',
            'Migration_Progress_Title': '新しいバージョンへ更新しています',
            'Migration_Progress_Body': 'システムのバージョンアップに伴い、保存済みのデータを引き継いでいます。',
            'Migration_Progress_Wait': 'しばらくお待ちください。',
            'Migration_Complete_Title': 'バージョンアップが完了しました',
            'Migration_Complete_Body': '保存済みのデータは引き継がれています。',
            'Migration_Action_Title': '保存データの移行に操作が必要です',
            'Migration_Limit_Title': 'ページの表示上限',
            'Migration_Connect': 'Notion に再接続',
            'Migration_Reconnect': '保存したデータセットがある Notion ワークスペースに再接続すると、移行が続きます。',
            'Migration_Check_Connection': '保存したデータセットのワークスペースに接続できていることを確認し、移行を再試行してください。',
            'Migration_authorize': 'Notion への接続を開始できませんでした。通信状況を確認し、もう一度再接続してください。',
            'Migration_Pending_other': '移行待ちのデータセットが{{count}}件あります。',
            'Migration_ambiguous': 'データベースに複数のデータソースがあります。Notion の構成を確認し、移行先を一意に特定できる状態で再試行してください。',
            'Migration_unavailable': 'データベースにアクセスできません。インテグレーションに権限を付与して再試行してください。',
            'Migration_invalid': '保存データを変換できませんでした。ブラウザーの保存データを保持したまま、サポートにお問い合わせください。',
            'Migration_storage': 'ブラウザーの保存領域にアクセスできないか、空き容量が不足しています。このサイトのストレージを許可するか空き容量を確保し、再試行してください。',
            'Migration_request': 'Notion に接続できませんでした。接続と認証を確認して再試行してください。',
            'Migration_changed': '移行開始後に旧データが変更されました。旧版を開いているタブを閉じ、保存データを保持したままサポートにお問い合わせください。',
            'Migration_Retry': '移行を再試行',

            'Setting': '設定',
            'Next': '次へ',
            'Back': '戻る',
            'Save': '保存',
            'Close': '閉じる',
            'Filter': '絞り込み',
            'Keyword': 'キーワード',
            'New': '新規作成',

            'Property': '項目',
            'No_Target': '選択可能項目なし',

            'Msg_Select_Database': 'リレーション項目のあるデータソースを選択してください。',
            'Msg_Select_Database_Sup': 'リレーションでつながるデータソースの親データベースに権限を付与してください。',
            'Msg_Auth_Database': 'Notionの認証を行う',
            'Msg_Select_Relation': 'リレーション項目を選択してください',
            'Msg_Select_UsingProperties': '使用する項目を選択してください（選択項目→フィルタ機能、URL項目→コンテキストメニューからURL先を開けます）',
            'Msg_Load_LatestData': '最新データを取得します',

            'Style_Setting': 'スタイル設定',

            'Msg_Select_StyleTarget': 'スタイルを変更する対象を選択してください',
            'Msg_Select_Style': 'スタイルを選択してください',

            'Get_Data': '最新データ取得',
            'Loading': '{{name}}取得中...',
            'ReLayout': '再レイアウト',

            'Open_Notion': 'Notionで開く',
            'Create_Page': '{{name}}作成',
            'Create_Relation': 'リレーション作成',
            'Remove_Relation': '削除',

            'Guide': '操作説明',

            'Guide_NodeClick': 'ノードを右クリックまたはロングタップすると、ノードに対するメニューが表示されます。',
            'Guide_CoreClick': 'ノード以外の場所を右クリックまたはロングタップすると、ページ作成メニューが表示されます。',
            'Guide_EdgeClick': 'リレーションを右クリックまたはロングタップすると、リレーションに対するメニューが表示されます。',

            'Guide_CreateRelation': 'リレーション先を選択してください。',

            'Data_Source_Page_Limit': 'データが10,000件を超えているため、最大10,000件まで表示します。',
            'Error_GetData': 'データ取得に失敗しました。データベースが存在していることと権限が付与されていることを確認してください',
            'Error_GetDbList': 'データベース情報取得に失敗しました。しばらく時間を置いてから再度試してください',
            'Error_CreatePage': 'ページ作成に失敗しました。データベースに権限が付与されていることを確認してください',
            'Error_CreateRelation': 'リレーション作成に失敗しました。データベースに権限が付与されていることを確認してください',
            'Error_RemoveRelation': 'リレーション削除に失敗しました。データベースに権限が付与されていることを確認してください',

            'Warn_UrlNotExist': 'このページにはURLが設定されていません。',
        }
    }
} as Resource;
export default resources;
