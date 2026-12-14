(function (window, document) {
    'use strict';

    const UNIT_KG = { kg: 1, quintal: 100, tonne: 1000 };

    const FA_I18N = {
        en: {
            hero_title: 'Farm Accounts',
            hero_sub: 'Simple crop and season ledger: record harvests, sales, buyer payments, paid expenses, own use or loss, and exact stock balance.',
            back_dashboard: 'Back to Dashboard',
            refresh: 'Refresh',
            auth_title: 'Please log in to open your Farm Accounts',
            auth_desc: 'Your harvests, sales, payments, and expenses stay private to your farmer account.',
            auth_btn: 'Go to Login',
            kpi_harvested: 'Harvested',
            kpi_stock_left: 'Stock Left',
            kpi_sales_amt: 'Sales Amount',
            kpi_pending: 'Money Pending',
            kpi_expenses: 'Paid Expenses',
            kpi_cash_balance: 'Cash Balance',
            tab_summary: 'Summary',
            tab_harvest: 'Add Harvest',
            tab_sale: 'Add Sale',
            tab_payment: 'Add Payment',
            tab_expense: 'Add Expense',
            tab_stock_use: 'Own Use / Loss',
            tab_records: 'Records',
            summary_heading: 'Crop & Season Summary',
            accounting_note: 'Unsold crop and unpaid family work are not counted.',
            harvest_heading: 'Record Harvest',
            sale_heading: 'Record Sale',
            payment_heading: 'Record Buyer Payment',
            expense_heading: 'Record Paid Expense',
            stock_use_heading: 'Record Own Use or Loss',
            records_heading: 'Records History',
            lbl_crop: 'Crop',
            lbl_season: 'Season',
            lbl_plot_optional: 'Plot (optional)',
            no_plot: 'No specific plot',
            lbl_date: 'Date',
            lbl_quantity: 'Quantity',
            lbl_unit: 'Unit',
            lbl_buyer_optional: 'Buyer Name (optional)',
            lbl_price_per_unit: 'Price per selected unit (₹)',
            lbl_which_sale: 'Which Sale (Pending Balance)',
            lbl_amount_inr: 'Amount (₹)',
            lbl_payment_method: 'Payment Method',
            lbl_note_optional: 'Note (optional)',
            lbl_expense_category: 'Category (Already Paid)',
            lbl_use_type: 'Type',
            lbl_reason: 'Reason',
            lbl_filter_type: 'Entry Type',
            lbl_filter_status: 'Status',
            lbl_filter_crop: 'Crop Filter',
            use_own_use: 'Own Use (Home / Seed)',
            use_loss: 'Crop Loss / Spoilage',
            btn_save_harvest: 'Save Harvest',
            btn_save_sale: 'Save Sale',
            btn_save_payment: 'Save Payment',
            btn_save_expense: 'Save Expense',
            btn_save_stock_use: 'Save Own Use / Loss',
            btn_fill_pending: 'Fill Pending Amount',
            btn_cancel_entry: 'Cancel Entry',
            btn_confirm_cancel: 'Confirm Cancel',
            btn_keep_entry: 'Keep Entry',
            cancel_reason_placeholder: 'Why are you cancelling? (min 3 characters)',
            avail_stock_label: 'Available stock for selected crop/season:',
            sale_amount_label: 'Sale amount:',
            kg_conv_guide: '1 quintal = 100 kg | 1 tonne = 1,000 kg',
            empty_summary: 'No records yet. Start by tapping "Add Harvest" above.',
            empty_records: 'No matching records found.',
            no_pending_sales: 'No active sales with pending payment.',
            stat_harvested: 'Harvested',
            stat_sold: 'Sold',
            stat_own_use: 'Own Use',
            stat_loss: 'Loss',
            stat_stock_left: 'Stock Left',
            stat_sales_amt: 'Sales Amount',
            stat_received: 'Money Received',
            stat_pending: 'Money Pending',
            stat_expenses: 'Paid Expenses',
            stat_cash_balance: 'Cash Balance',
            stat_sales_minus_exp: 'Sales Minus Expenses',
            badge_harvest: 'Harvest',
            badge_sale: 'Sale',
            badge_payment: 'Payment',
            badge_expense: 'Expense',
            badge_own_use: 'Own Use',
            badge_loss: 'Loss',
            status_active: 'Active',
            status_cancelled: 'Cancelled',
            filter_all_types: 'All Types',
            filter_all_status: 'All Statuses',
            saved_ok: 'Saved successfully.',
            dedup_ok: 'Already saved (duplicate submit prevented).',
            cancelled_ok: 'Entry cancelled.',
            err_required: 'Please fill all required fields cleanly.',
            err_cancel_reason: 'Please enter a cancellation reason (at least 3 characters).',
            err_no_pending_sale: 'Please select an active sale with pending balance.',
            saving: 'Saving...',
            seasons: { 'Kharif': 'Kharif', 'Rabi': 'Rabi', 'Summer': 'Summer', 'Zaid': 'Zaid', 'Whole Year': 'Whole Year' },
            units: { kg: 'kg (Kilogram)', quintal: 'Quintal (100 kg)', tonne: 'Tonne (1,000 kg)' },
            methods: { cash: 'Cash', upi: 'UPI', bank_transfer: 'Bank Transfer', cheque: 'Cheque', mandi_settlement: 'Mandi Settlement' },
            categories: {
                'Seeds': 'Seeds', 'Fertilizers': 'Fertilizers', 'Pesticides': 'Pesticides', 'Labour': 'Labour',
                'Machinery': 'Machinery', 'Irrigation': 'Irrigation', 'Land rent': 'Land rent',
                'Transportation': 'Transportation', 'Marketing charges': 'Marketing charges', 'Other expenses': 'Other expenses'
            }
        },
        kn: {
            hero_title: 'ಕೃಷಿ ಲೆಕ್ಕಪತ್ರ',
            hero_sub: 'ಬೆಳೆ ಮತ್ತು ಹಂಗಾಮುವಾರು ಸರಳ ಲೆಕ್ಕ: ಕೊಯ್ಲು, ಮಾರಾಟ, ಪಾವತಿ, ವೆಚ್ಚ, ಸ್ವಂತ ಬಳಕೆ/ನಷ್ಟ ಮತ್ತು ನಿಖರ ದಾಸ್ತಾನು ದಾಖಲಿಸಿ.',
            back_dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್‌ಗೆ ಹಿಂತಿರುಗಿ',
            refresh: 'ರಿಫ್ರೆಶ್',
            auth_title: 'ಕೃಷಿ ಲೆಕ್ಕಪತ್ರ ತೆರೆಯಲು ದಯವಿಟ್ಟು ಲಾಗಿನ್ ಆಗಿ',
            auth_desc: 'ನಿಮ್ಮ ಕೊಯ್ಲು, ಮಾರಾಟ, ಪಾವತಿ ಮತ್ತು ವೆಚ್ಚಗಳು ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ಮಾತ್ರ ಸುರಕ್ಷಿತವಾಗಿರುತ್ತವೆ.',
            auth_btn: 'ಲಾಗಿನ್‌ಗೆ ಹೋಗಿ',
            kpi_harvested: 'ಒಟ್ಟು ಕೊಯ್ಲು',
            kpi_stock_left: 'ಬಾಕಿ ದಾಸ್ತಾನು',
            kpi_sales_amt: 'ಮಾರಾಟ ಮೊತ್ತ',
            kpi_pending: 'ಬರಬೇಕಾದ ಬಾಕಿ',
            kpi_expenses: 'ಪಾವತಿಸಿದ ವೆಚ್ಚ',
            kpi_cash_balance: 'ನಗದು ಶುಲ್ಕ/ಶೇಷ',
            tab_summary: 'ಸಾರಾಂಶ',
            tab_harvest: 'ಕೊಯ್ಲು ಸೇರಿಸಿ',
            tab_sale: 'ಮಾರಾಟ ಸೇರಿಸಿ',
            tab_payment: 'ಪಾವತಿ ಸೇರಿಸಿ',
            tab_expense: 'ವೆಚ್ಚ ಸೇರಿಸಿ',
            tab_stock_use: 'ಬಳಕೆ / ನಷ್ಟ',
            tab_records: 'ದಾಖಲೆಗಳು',
            summary_heading: 'ಬೆಳೆ ಮತ್ತು ಹಂಗಾಮು ಸಾರಾಂಶ',
            accounting_note: 'ಮಾರಾಟವಾಗದ ಬೆಳೆ ಮತ್ತು ವೇತನವಿಲ್ಲದ ಕುಟುಂಬ ಶ್ರಮವನ್ನು ಲೆಕ್ಕಕ್ಕೆ ಸೇರಿಸಿಲ್ಲ.',
            harvest_heading: 'ಕೊಯ್ಲು ದಾಖಲಿಸಿ',
            sale_heading: 'ಮಾರಾಟ ದಾಖಲಿಸಿ',
            payment_heading: 'ಖರೀದಿದಾರರ ಪಾವತಿ ದಾಖಲಿಸಿ',
            expense_heading: 'ಪಾವತಿಸಿದ ವೆಚ್ಚ ದಾಖಲಿಸಿ',
            stock_use_heading: 'ಸ್ವಂತ ಬಳಕೆ ಅಥವಾ ನಷ್ಟ ದಾಖಲಿಸಿ',
            records_heading: 'ದಾಖಲೆಗಳ ಪಟ್ಟಿ',
            lbl_crop: 'ಬೆಳೆ',
            lbl_season: 'ಹಂಗಾಮು',
            lbl_plot_optional: 'ಜಮೀನು / ಪ್ಲಾಟ್ (ಐಚ್ಛಿಕ)',
            no_plot: 'ನಿರ್ದಿಷ್ಟ ಪ್ಲಾಟ್ ಇಲ್ಲ',
            lbl_date: 'ದಿನಾಂಕ',
            lbl_quantity: 'ಪ್ರಮಾಣ',
            lbl_unit: 'ಘಟಕ',
            lbl_buyer_optional: 'ಖರೀದಿದಾರರ ಹೆಸರು (ಐಚ್ಛಿಕ)',
            lbl_price_per_unit: 'ಪ್ರತಿ ಘಟಕದ ಬೆಲೆ (₹)',
            lbl_which_sale: 'ಯಾವ ಮಾರಾಟ (ಬಾಕಿ ಮೊತ್ತ)',
            lbl_amount_inr: 'ಮೊತ್ತ (₹)',
            lbl_payment_method: 'ಪಾವತಿ ವಿಧಾನ',
            lbl_note_optional: 'ಟಿಪ್ಪಣಿ (ಐಚ್ಛಿಕ)',
            lbl_expense_category: 'ವೆಚ್ಚದ ವರ್ಗ (ಪಾವತಿಸಿದ್ದು)',
            lbl_use_type: 'ವಿಧ',
            lbl_reason: 'ಕಾರಣ',
            lbl_filter_type: 'ದಾಖಲೆ ವಿಧ',
            lbl_filter_status: 'ಸ್ಥಿತಿ',
            lbl_filter_crop: 'ಬೆಳೆ ಹುಡುಕಾಟ',
            use_own_use: 'ಸ್ವಂತ ಬಳಕೆ (ಮನೆ / ಬೀಜ)',
            use_loss: 'ಬೆಳೆ ನಷ್ಟ / ಹಾನಿ',
            btn_save_harvest: 'ಕೊಯ್ಲು ಉಳಿಸಿ',
            btn_save_sale: 'ಮಾರಾಟ ಉಳಿಸಿ',
            btn_save_payment: 'ಪಾವತಿ ಉಳಿಸಿ',
            btn_save_expense: 'ವೆಚ್ಚ ಉಳಿಸಿ',
            btn_save_stock_use: 'ಬಳಕೆ / ನಷ್ಟ ಉಳಿಸಿ',
            btn_fill_pending: 'ಬಾಕಿ ಮೊತ್ತ ತುಂಬಿಸಿ',
            btn_cancel_entry: 'ದಾಖಲೆ ರದ್ದುಮಾಡಿ',
            btn_confirm_cancel: 'ರದ್ದತಿ ದೃಢೀಕರಿಸಿ',
            btn_keep_entry: 'ಉಳಿಸಿಕೊಳ್ಳಿ',
            cancel_reason_placeholder: 'ರದ್ದುಮಾಡಲು ಕಾರಣ ಬರೆಯಿರಿ (ಕನಿಷ್ಠ 3 ಅಕ್ಷರಗಳು)',
            avail_stock_label: 'ಆಯ್ದ ಬೆಳೆ/ಹಂಗಾಮಿಗೆ ಲಭ್ಯ ದಾಸ್ತಾನು:',
            sale_amount_label: 'ಮಾರಾಟ ಮೊತ್ತ:',
            kg_conv_guide: '1 ಕ್ವಿಂಟಲ್ = 100 ಕೆಜಿ | 1 ಟನ್ = 1,000 ಕೆಜಿ',
            empty_summary: 'ಇನ್ನೂ ಯಾವುದೇ ದಾಖಲೆಗಳಿಲ್ಲ. ಮೇಲೆ "ಕೊಯ್ಲು ಸೇರಿಸಿ" ಒತ್ತಿ.',
            empty_records: 'ಹೊಂದಾಣಿಕೆಯ ದಾಖಲೆಗಳು ಕಂಡುಬಂದಿಲ್ಲ.',
            no_pending_sales: 'ಬಾಕಿ ಇರುವ ಸಕ್ರಿಯ ಮಾರಾಟಗಳಿಲ್ಲ.',
            stat_harvested: 'ಕೊಯ್ಲು',
            stat_sold: 'ಮಾರಾಟ',
            stat_own_use: 'ಸ್ವಂತ ಬಳಕೆ',
            stat_loss: 'ನಷ್ಟ',
            stat_stock_left: 'ಬಾಕಿ ದಾಸ್ತಾನು',
            stat_sales_amt: 'ಮಾರಾಟ ಮೊತ್ತ',
            stat_received: 'ಬಂದ ಹಣ',
            stat_pending: 'ಬಾಕಿ ಹಣ',
            stat_expenses: 'ಪಾವತಿಸಿದ ವೆಚ್ಚ',
            stat_cash_balance: 'ನಗದು ಶೇಷ',
            stat_sales_minus_exp: 'ಮಾರಾಟ ಕಳೆದು ವೆಚ್ಚ',
            badge_harvest: 'ಕೊಯ್ಲು',
            badge_sale: 'ಮಾರಾಟ',
            badge_payment: 'ಪಾವತಿ',
            badge_expense: 'ವೆಚ್ಚ',
            badge_own_use: 'ಸ್ವಂತ ಬಳಕೆ',
            badge_loss: 'ನಷ್ಟ',
            status_active: 'ಸಕ್ರಿಯ',
            status_cancelled: 'ರದ್ದಾಗಿದೆ',
            filter_all_types: 'ಎಲ್ಲಾ ವಿಧಗಳು',
            filter_all_status: 'ಎಲ್ಲಾ ಸ್ಥಿತಿಗಳು',
            saved_ok: 'ಯಶಸ್ವಿಯಾಗಿ ಉಳಿಸಲಾಗಿದೆ.',
            dedup_ok: 'ಈಗಾಗಲೇ ಉಳಿಸಲಾಗಿದೆ (ನಕಲಿ ಉಳಿಸುವಿಕೆಯನ್ನು ತಡೆಯಲಾಗಿದೆ).',
            cancelled_ok: 'ದಾಖಲೆ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.',
            err_required: 'ದಯವಿಟ್ಟು ಅಗತ್ಯವಿರುವ ಎಲ್ಲಾ ವಿವರಗಳನ್ನು ಭರ್ತಿ ಮಾಡಿ.',
            err_cancel_reason: 'ದಯವಿಟ್ಟು ರದ್ದತಿ ಕಾರಣವನ್ನು ಬರೆಯಿರಿ (ಕನಿಷ್ಠ 3 ಅಕ್ಷರಗಳು).',
            err_no_pending_sale: 'ದಯವಿಟ್ಟು ಬಾಕಿ ಇರುವ ಮಾರಾಟವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',
            saving: 'ಉಳಿಸಲಾಗುತ್ತಿದೆ...',
            seasons: { 'Kharif': 'ಮುಂಗಾರು (ಖಾರಿಫ್)', 'Rabi': 'ಹಿಂಗಾರು (ರಬಿ)', 'Summer': 'ಬೇಸಿಗೆ', 'Zaid': 'ಜೈದ್', 'Whole Year': 'ಪೂರ್ಣ ವರ್ಷ' },
            units: { kg: 'ಕೆಜಿ (kg)', quintal: 'ಕ್ವಿಂಟಲ್ (100 ಕೆಜಿ)', tonne: 'ಟನ್ (1,000 ಕೆಜಿ)' },
            methods: { cash: 'ನಗದು', upi: 'UPI', bank_transfer: 'ಬ್ಯಾಂಕ್ ವರ್ಗಾವಣೆ', cheque: 'ಚೆಕ್', mandi_settlement: 'ಮಂಡಿ ಇತ್ಯರ್ಥ' },
            categories: {
                'Seeds': 'ಬೀಜಗಳು', 'Fertilizers': 'ಗೊಬ್ಬರಗಳು', 'Pesticides': 'ಕೀಟನಾಶಕಗಳು', 'Labour': 'ಕೂಲಿ',
                'Machinery': 'ಯಂತ್ರೋಪಕರಣ', 'Irrigation': 'ನೀರಾವರಿ', 'Land rent': 'ಭೂ ಬಾಡಿಗೆ',
                'Transportation': 'ಸಾಗಾಣಿಕೆ', 'Marketing charges': 'ಮಾರುಕಟ್ಟೆ ಶುಲ್ಕ', 'Other expenses': 'ಇತರ ವೆಚ್ಚಗಳು'
            }
        },
        te: {
            hero_title: 'పంట ఖాతాలు',
            hero_sub: 'పంట మరియు కాలం వారీ సులభమైన ఖాతా: దిగుబడి, అమ్మకాలు, అందిన డబ్బు, ఖర్చులు, సొంత వాడకం/నష్టం మరియు నిల్వ వివరాలు నమోదు చేయండి.',
            back_dashboard: 'డ్యాష్‌బోర్డ్‌కు తిరిగి వెళ్ళు',
            refresh: 'రిఫ్రెష్',
            auth_title: 'మీ పంట ఖాతాలను చూడటానికి దయచేసి లాగిన్ చేయండి',
            auth_desc: 'మీ దిగుబడి, అమ్మకాలు, చెల్లింపులు మరియు ఖర్చులు మీ రైతు ఖాతాలో సురక్షితంగా ఉంటాయి.',
            auth_btn: 'లాగిన్ పేజీకి వెళ్ళండి',
            kpi_harvested: 'మొత్తం దిగుబడి',
            kpi_stock_left: 'మిగిలిన నిల్వ',
            kpi_sales_amt: 'అమ్మకాల మొత్తం',
            kpi_pending: 'రావాల్సిన బాకీ',
            kpi_expenses: 'చెల్లించిన ఖర్చులు',
            kpi_cash_balance: 'నగదు నిల్వ',
            tab_summary: 'సారాంశం',
            tab_harvest: 'దిగుబడి చేర్చు',
            tab_sale: 'అమ్మకం చేర్చు',
            tab_payment: 'చెల్లింపు చేర్చు',
            tab_expense: 'ఖర్చు చేర్చు',
            tab_stock_use: 'వాడకం / నష్టం',
            tab_records: 'నమోదుల జాబితా',
            summary_heading: 'పంట & కాలం సారాంశం',
            accounting_note: 'అమ్మని పంట మరియు జీతం లేని కుటుంబ శ్రమ ఇందులో లెక్కించబడలేదు.',
            harvest_heading: 'దిగుబడి నమోదు',
            sale_heading: 'అమ్మకం నమోదు',
            payment_heading: 'కొనుగోలుదారు చెల్లింపు నమోదు',
            expense_heading: 'చెల్లించిన ఖర్చు నమోదు',
            stock_use_heading: 'సొంత వాడకం లేదా నష్టం నమోదు',
            records_heading: 'నమోదుల చరిత్ర',
            lbl_crop: 'పంట',
            lbl_season: 'కాలం',
            lbl_plot_optional: 'పొలం / ప్లాట్ (ఐచ్ఛికం)',
            no_plot: 'నిర్దిష్ట పొలం లేదు',
            lbl_date: 'తేదీ',
            lbl_quantity: 'పరిమాణం',
            lbl_unit: 'కొలత యూనిట్',
            lbl_buyer_optional: 'కొనుగోలుదారు పేరు (ఐచ్ఛికం)',
            lbl_price_per_unit: 'యూనిట్‌కు ధర (₹)',
            lbl_which_sale: 'ఏ అమ్మకం (రావాల్సిన బాకీ)',
            lbl_amount_inr: 'మొత్తం (₹)',
            lbl_payment_method: 'చెల్లింపు విధానం',
            lbl_note_optional: 'గమనిక (ఐచ్ఛికం)',
            lbl_expense_category: 'ఖర్చు విభాగం (చెల్లించినది)',
            lbl_use_type: 'రకం',
            lbl_reason: 'కారణం',
            lbl_filter_type: 'నమోదు రకం',
            lbl_filter_status: 'స్థితి',
            lbl_filter_crop: 'పంట ఫిల్టర్',
            use_own_use: 'సొంత వాడకం (ఇల్లు / విత్తనం)',
            use_loss: 'పంట నష్టం / వృథా',
            btn_save_harvest: 'దిగుబడి సేవ్ చేయండి',
            btn_save_sale: 'అమ్మకం సేవ్ చేయండి',
            btn_save_payment: 'చెల్లింపు సేవ్ చేయండి',
            btn_save_expense: 'ఖర్చు సేవ్ చేయండి',
            btn_save_stock_use: 'వాడకం / నష్టం సేవ్ చేయండి',
            btn_fill_pending: 'బాకీ మొత్తం నింపండి',
            btn_cancel_entry: 'నమోదు రద్దు చేయండి',
            btn_confirm_cancel: 'రద్దు నిర్ధారించండి',
            btn_keep_entry: 'ఉంచండి',
            cancel_reason_placeholder: 'రద్దు చేయడానికి కారణం రాయండి (కనీసం 3 అక్షరాలు)',
            avail_stock_label: 'ఎంచుకున్న పంట/కాలానికి అందుబాటు నిల్వ:',
            sale_amount_label: 'అమ్మకం మొత్తం:',
            kg_conv_guide: '1 క్వింటాల్ = 100 కిలోలు | 1 టన్ను = 1,000 కిలోలు',
            empty_summary: 'ఇంకా నమోదులు లేవు. పైన "దిగుబడి చేర్చు" నొక్కండి.',
            empty_records: 'సరిపోయే నమోదులు లేవు.',
            no_pending_sales: 'బాకీ ఉన్న అమ్మకాలు లేవు.',
            stat_harvested: 'దిగుబడి',
            stat_sold: 'అమ్మకం',
            stat_own_use: 'సొంత వాడకం',
            stat_loss: 'నష్టం',
            stat_stock_left: 'మిగిలిన నిల్వ',
            stat_sales_amt: 'అమ్మకాల మొత్తం',
            stat_received: 'అందిన డబ్బు',
            stat_pending: 'రావాల్సిన బాకీ',
            stat_expenses: 'ఖర్చులు',
            stat_cash_balance: 'నగదు నిల్వ',
            stat_sales_minus_exp: 'అమ్మకాలు మైనస్ ఖర్చులు',
            badge_harvest: 'దిగుబడి',
            badge_sale: 'అమ్మకం',
            badge_payment: 'చెల్లింపు',
            badge_expense: 'ఖర్చు',
            badge_own_use: 'సొంత వాడకం',
            badge_loss: 'నష్టం',
            status_active: 'యాక్టివ్',
            status_cancelled: 'రద్దయింది',
            filter_all_types: 'అన్ని రకాలు',
            filter_all_status: 'అన్ని స్థితులు',
            saved_ok: 'విజయవంతంగా సేవ్ చేయబడింది.',
            dedup_ok: 'ఇప్పటికే సేవ్ చేయబడింది (రెట్టింపు నమోదు నిరోధించబడింది).',
            cancelled_ok: 'నమోదు రద్దు చేయబడింది.',
            err_required: 'దయచేసి అవసరమైన అన్ని వివరాలను నమోదు చేయండి.',
            err_cancel_reason: 'దయచేసి రద్దు కారణాన్ని నమోదు చేయండి (కనీసం 3 అక్షరాలు).',
            err_no_pending_sale: 'దయచేసి బాకీ ఉన్న అమ్మకాన్ని ఎంచుకోండి.',
            saving: 'సేవ్ అవుతోంది...',
            seasons: { 'Kharif': 'ఖరీఫ్', 'Rabi': 'రబీ', 'Summer': 'వేసవి', 'Zaid': 'జైద్', 'Whole Year': 'సంవత్సరం మొత్తం' },
            units: { kg: 'కిలోలు (kg)', quintal: 'క్వింటాల్ (100 కిలోలు)', tonne: 'టన్ను (1,000 కిలోలు)' },
            methods: { cash: 'నగదు', upi: 'UPI', bank_transfer: 'బ్యాంక్ బదిలీ', cheque: 'చెక్', mandi_settlement: 'మండీ సెటిల్‌మెంట్' },
            categories: {
                'Seeds': 'విత్తనాలు', 'Fertilizers': 'ఎరువులు', 'Pesticides': 'పురుగుమందులు', 'Labour': 'కూలి',
                'Machinery': 'యంత్రాలు', 'Irrigation': 'నీటిపారుదల', 'Land rent': 'భూమి కౌలు',
                'Transportation': 'రవాణా', 'Marketing charges': 'మార్కెటింగ్ ఖర్చులు', 'Other expenses': 'ఇతర ఖర్చులు'
            }
        },
        hi: {
            hero_title: 'कृषि खाते',
            hero_sub: 'फसल और मौसम के अनुसार आसान खाता: कटाई, बिक्री, भुगतान, खर्च, स्वयं उपयोग या नुकसान और सही स्टॉक दर्ज करें।',
            back_dashboard: 'डैशबोर्ड पर लौटें',
            refresh: 'रीफ्रेश',
            auth_title: 'कृषि खाते खोलने के लिए कृपया लॉग इन करें',
            auth_desc: 'आपकी कटाई, बिक्री, भुगतान और खर्च केवल आपके किसान खाते में सुरक्षित रहते हैं।',
            auth_btn: 'लॉग इन पर जाएं',
            kpi_harvested: 'कुल कटाई',
            kpi_stock_left: 'बचा स्टॉक',
            kpi_sales_amt: 'बिक्री राशि',
            kpi_pending: 'बकाया राशि',
            kpi_expenses: 'भुगतान किया खर्च',
            kpi_cash_balance: 'नकद शेष',
            tab_summary: 'सारांश',
            tab_harvest: 'कटाई जोड़ें',
            tab_sale: 'बिक्री जोड़ें',
            tab_payment: 'भुगतान जोड़ें',
            tab_expense: 'खर्च जोड़ें',
            tab_stock_use: 'उपयोग / नुकसान',
            tab_records: 'सभी प्रविष्टियाँ',
            summary_heading: 'फसल और मौसम सारांश',
            accounting_note: 'बिना बिकी फसल और अवैतनिक पारिवारिक श्रम को इसमें गिना नहीं गया है।',
            harvest_heading: 'कटाई दर्ज करें',
            sale_heading: 'बिक्री दर्ज करें',
            payment_heading: 'खरीदार भुगतान दर्ज करें',
            expense_heading: 'भुगतान किया खर्च दर्ज करें',
            stock_use_heading: 'स्वयं उपयोग या नुकसान दर्ज करें',
            records_heading: 'प्रविष्टियों का इतिहास',
            lbl_crop: 'फसल',
            lbl_season: 'मौसम',
            lbl_plot_optional: 'खेत / प्लॉट (वैकल्पिक)',
            no_plot: 'कोई विशिष्ट प्लॉट नहीं',
            lbl_date: 'तारीख',
            lbl_quantity: 'मात्रा',
            lbl_unit: 'इकाई',
            lbl_buyer_optional: 'खरीदार का नाम (वैकल्पिक)',
            lbl_price_per_unit: 'प्रति इकाई मूल्य (₹)',
            lbl_which_sale: 'कौन सी बिक्री (बकाया)',
            lbl_amount_inr: 'राशि (₹)',
            lbl_payment_method: 'भुगतान का तरीका',
            lbl_note_optional: 'टिप्पणी (वैकल्पिक)',
            lbl_expense_category: 'खर्च श्रेणी (भुगतान किया हुआ)',
            lbl_use_type: 'प्रकार',
            lbl_reason: 'कारण',
            lbl_filter_type: 'प्रविष्टि प्रकार',
            lbl_filter_status: 'स्थिति',
            lbl_filter_crop: 'फसल खोजें',
            use_own_use: 'स्वयं उपयोग (घर / बीज)',
            use_loss: 'फसल नुकसान / खराबी',
            btn_save_harvest: 'कटाई सहेजें',
            btn_save_sale: 'बिक्री सहेजें',
            btn_save_payment: 'भुगतान सहेजें',
            btn_save_expense: 'खर्च सहेजें',
            btn_save_stock_use: 'उपयोग / नुकसान सहेजें',
            btn_fill_pending: 'पूरी बकाया राशि भरें',
            btn_cancel_entry: 'प्रविष्टि रद्द करें',
            btn_confirm_cancel: 'रद्द की पुष्टि करें',
            btn_keep_entry: 'बनाए रखें',
            cancel_reason_placeholder: 'रद्द करने का कारण लिखें (कम से कम 3 अक्षर)',
            avail_stock_label: 'चुनी फसल/मौसम का उपलब्ध स्टॉक:',
            sale_amount_label: 'बिक्री राशि:',
            kg_conv_guide: '1 क्विंटल = 100 किग्रा | 1 टन = 1,000 किग्रा',
            empty_summary: 'अभी कोई प्रविष्टि नहीं है। ऊपर "कटाई जोड़ें" दबाएं।',
            empty_records: 'कोई मिलान प्रविष्टि नहीं मिली।',
            no_pending_sales: 'बकाया भुगतान वाली कोई सक्रिय बिक्री नहीं है।',
            stat_harvested: 'कटाई',
            stat_sold: 'बिक्री',
            stat_own_use: 'स्वयं उपयोग',
            stat_loss: 'नुकसान',
            stat_stock_left: 'बचा स्टॉक',
            stat_sales_amt: 'बिक्री राशि',
            stat_received: 'प्राप्त धन',
            stat_pending: 'बकाया धन',
            stat_expenses: 'खर्च',
            stat_cash_balance: 'नकद शेष',
            stat_sales_minus_exp: 'बिक्री घटाव खर्च',
            badge_harvest: 'कटाई',
            badge_sale: 'बिक्री',
            badge_payment: 'भुगतान',
            badge_expense: 'खर्च',
            badge_own_use: 'स्वयं उपयोग',
            badge_loss: 'नुकसान',
            status_active: 'सक्रिय',
            status_cancelled: 'रद्द',
            filter_all_types: 'सभी प्रकार',
            filter_all_status: 'सभी स्थितियाँ',
            saved_ok: 'सफलतापूर्वक सहेजा गया।',
            dedup_ok: 'पहले ही सहेजा जा चुका है (दोहरी प्रविष्टि रोकी गई)।',
            cancelled_ok: 'प्रविष्टि रद्द की गई।',
            err_required: 'कृपया सभी आवश्यक विवरण भरें।',
            err_cancel_reason: 'कृपया रद्द करने का कारण लिखें (कम से कम 3 अक्षर)।',
            err_no_pending_sale: 'कृपया बकाया राशि वाली बिक्री चुनें।',
            saving: 'सहेजा जा रहा है...',
            seasons: { 'Kharif': 'खरीफ', 'Rabi': 'रबी', 'Summer': 'ग्रीष्म', 'Zaid': 'जायद', 'Whole Year': 'पूरा वर्ष' },
            units: { kg: 'किग्रा (kg)', quintal: 'क्विंटल (100 किग्रा)', tonne: 'टन (1,000 किग्रा)' },
            methods: { cash: 'नकद', upi: 'UPI', bank_transfer: 'बैंक ट्रांसफर', cheque: 'चेक', mandi_settlement: 'मंडी निपटान' },
            categories: {
                'Seeds': 'बीज', 'Fertilizers': 'उर्वरक / खाद', 'Pesticides': 'कीटनाशक', 'Labour': 'मजदूरी',
                'Machinery': 'मशीनरी', 'Irrigation': 'सिंचाई', 'Land rent': 'भूमि किराया',
                'Transportation': 'परिवहन', 'Marketing charges': 'मंडी शुल्क', 'Other expenses': 'अन्य खर्च'
            }
        },
        ta: {
            hero_title: 'பண்ணை கணக்குகள்',
            hero_sub: 'பயிர் மற்றும் பருவ வாரியான எளிய கணக்கு: அறுவடை, விற்பனை, வரவு, செலவு, சொந்த பயன்பாடு/இழப்பு மற்றும் இருப்பைப் பதிவு செய்யுங்கள்.',
            back_dashboard: 'முகப்புக்குத் திரும்பு',
            refresh: 'புதுப்பி',
            auth_title: 'பண்ணை கணக்குகளைத் திறக்க உள்நுழையவும்',
            auth_desc: 'உங்கள் அறுவடை, விற்பனை, வரவு மற்றும் செலவுகள் உங்கள் கணக்கில் பாதுகாப்பாக இருக்கும்.',
            auth_btn: 'உள்நுழைவுக்குச் செல்',
            kpi_harvested: 'மொத்த அறுவடை',
            kpi_stock_left: 'மீதமுள்ள இருப்பு',
            kpi_sales_amt: 'விற்பனை தொகை',
            kpi_pending: 'வரவேண்டிய நிலுவை',
            kpi_expenses: 'செலவுகள்',
            kpi_cash_balance: 'பண இருப்பு',
            tab_summary: 'சுருக்கம்',
            tab_harvest: 'அறுவடை சேர்',
            tab_sale: 'விற்பனை சேர்',
            tab_payment: 'வரவு சேர்',
            tab_expense: 'செலவு சேர்',
            tab_stock_use: 'பயன்பாடு / இழப்பு',
            tab_records: 'பதிவுகள்',
            summary_heading: 'பயிர் & பருவ சுருக்கம்',
            accounting_note: 'விற்கப்படாத பயிர் மற்றும் ஊதியமற்ற குடும்ப உழைப்பு கணக்கில் சேர்க்கப்படவில்லை.',
            harvest_heading: 'அறுவடை பதிவு',
            sale_heading: 'விற்பனை பதிவு',
            payment_heading: 'கொள்முதல் வரவு பதிவு',
            expense_heading: 'செலுத்திய செலவு பதிவு',
            stock_use_heading: 'சொந்த பயன்பாடு அல்லது இழப்பு',
            records_heading: 'பதிவுகளின் வரலாறு',
            lbl_crop: 'பயிர்',
            lbl_season: 'பருவம்',
            lbl_plot_optional: 'நிலம் (விருப்பம்)',
            no_plot: 'குறிப்பிட்ட நிலம் இல்லை',
            lbl_date: 'தேதி',
            lbl_quantity: 'அளவு',
            lbl_unit: 'அலகு',
            lbl_buyer_optional: 'வாங்குபவர் பெயர் (விருப்பம்)',
            lbl_price_per_unit: 'ஒரு அலகு விலை (₹)',
            lbl_which_sale: 'எந்த விற்பனை (நிலுவை)',
            lbl_amount_inr: 'தொகை (₹)',
            lbl_payment_method: 'செலுத்தும் முறை',
            lbl_note_optional: 'குறிப்பு (விருப்பம்)',
            lbl_expense_category: 'செலவு வகை',
            lbl_use_type: 'வகை',
            lbl_reason: 'காரணம்',
            lbl_filter_type: 'பதிவு வகை',
            lbl_filter_status: 'நிலை',
            lbl_filter_crop: 'பயிர் தேடல்',
            use_own_use: 'சொந்த பயன்பாடு (வீடு / விதை)',
            use_loss: 'பயிர் இழப்பு / சேதம்',
            btn_save_harvest: 'அறுவடையைச் சேமி',
            btn_save_sale: 'விற்பனையைச் சேமி',
            btn_save_payment: 'வரவைச் சேமி',
            btn_save_expense: 'செலவைச் சேமி',
            btn_save_stock_use: 'பயன்பாடு / இழப்பைச் சேமி',
            btn_fill_pending: 'நிலுவைத் தொகையை நிரப்பு',
            btn_cancel_entry: 'பதிவை ரத்து செய்',
            btn_confirm_cancel: 'ரத்தை உறுதி செய்',
            btn_keep_entry: 'வைத்திரு',
            cancel_reason_placeholder: 'ரத்து செய்வதற்கான காரணம் (குறைந்தது 3 எழுத்துகள்)',
            avail_stock_label: 'தேர்ந்தெடுத்த பயிர்/பருவ இருப்பு:',
            sale_amount_label: 'விற்பனை தொகை:',
            kg_conv_guide: '1 குவிண்டால் = 100 கிலோ | 1 டன் = 1,000 கிலோ',
            empty_summary: 'இன்னும் பதிவுகள் இல்லை. மேலே "அறுவடை சேர்" அழுத்தவும்.',
            empty_records: 'பொருத்தமான பதிவுகள் இல்லை.',
            no_pending_sales: 'நிலுவையில் உள்ள விற்பனைகள் இல்லை.',
            stat_harvested: 'அறுவடை',
            stat_sold: 'விற்பனை',
            stat_own_use: 'சொந்த பயன்பாடு',
            stat_loss: 'இழப்பு',
            stat_stock_left: 'மீதமுள்ள இருப்பு',
            stat_sales_amt: 'விற்பனை தொகை',
            stat_received: 'பெற்ற தொகை',
            stat_pending: 'நிலுவைத் தொகை',
            stat_expenses: 'செலவுகள்',
            stat_cash_balance: 'பண இருப்பு',
            stat_sales_minus_exp: 'விற்பனை கழித்தல் செலவு',
            badge_harvest: 'அறுவடை',
            badge_sale: 'விற்பனை',
            badge_payment: 'வரவு',
            badge_expense: 'செலவு',
            badge_own_use: 'சொந்த பயன்பாடு',
            badge_loss: 'இழப்பு',
            status_active: 'செயலில்',
            status_cancelled: 'ரத்து',
            filter_all_types: 'அனைத்து வகைகள்',
            filter_all_status: 'அனைத்து நிலைகள்',
            saved_ok: 'வெற்றிகரமாக சேமிக்கப்பட்டது.',
            dedup_ok: 'ஏற்கனவே சேமிக்கப்பட்டது.',
            cancelled_ok: 'பதிவு ரத்து செய்யப்பட்டது.',
            err_required: 'தேவையான அனைத்து விவரங்களையும் நிரப்பவும்.',
            err_cancel_reason: 'ரத்து செய்யும் காரணத்தை உள்ளிடவும் (குறைந்தது 3 எழுத்துகள்).',
            err_no_pending_sale: 'நிலுவைத் தொகை உள்ள விற்பனையைத் தேர்ந்தெடுக்கவும்.',
            saving: 'சேமிக்கிறது...',
            seasons: { 'Kharif': 'காரீப்', 'Rabi': 'ரபி', 'Summer': 'கோடை', 'Zaid': 'சயத்', 'Whole Year': 'முழு ஆண்டு' },
            units: { kg: 'கிலோ (kg)', quintal: 'குவிண்டால் (100 கிலோ)', tonne: 'டன் (1,000 கிலோ)' },
            methods: { cash: 'ரொக்கம்', upi: 'UPI', bank_transfer: 'வங்கிப் பரிமாற்றம்', cheque: 'காசோலை', mandi_settlement: 'மண்டி தீர்வு' },
            categories: {
                'Seeds': 'விதைகள்', 'Fertilizers': 'உரங்கள்', 'Pesticides': 'பூச்சிக்கொல்லி', 'Labour': 'கூலி',
                'Machinery': 'இயந்திரம்', 'Irrigation': 'நீர்ப்பாசனம்', 'Land rent': 'நில வாடகை',
                'Transportation': 'போக்குவரத்து', 'Marketing charges': 'சந்தை கட்டணம்', 'Other expenses': 'பிற செலவுகள்'
            }
        },
        ml: {
            hero_title: 'കാർഷിക കണക്കുകൾ',
            hero_sub: 'വിളയും സീസണും അനുസരിച്ച് ലളിതമായ കണക്കുപുസ്തകം: വിളവെടുപ്പ്, വിൽപ്പന, പണം വരവ്, ചെലവുകൾ, സ്വന്തം ഉപയോഗം/നഷ്ടം എന്നിവ രേഖപ്പെടുത്തുക.',
            back_dashboard: 'ഡാഷ്ബോർഡിലേക്ക് മടങ്ങുക',
            refresh: 'പുതുക്കുക',
            auth_title: 'കാർഷിക കണക്കുകൾ തുറക്കാൻ ദയവായി ലോഗിൻ ചെയ്യുക',
            auth_desc: 'നിങ്ങളുടെ വിളവെടുപ്പ്, വിൽപ്പന, പണം വരവ്, ചെലവുകൾ എന്നിവ നിങ്ങളുടെ അക്കൗണ്ടിൽ സുരക്ഷിതമായിരിക്കും.',
            auth_btn: 'ലോഗിൻ പേജിലേക്ക് പോകുക',
            kpi_harvested: 'ആകെ വിളവെടുപ്പ്',
            kpi_stock_left: 'ബാക്കി സ്റ്റോക്ക്',
            kpi_sales_amt: 'വിൽപ്പന തുക',
            kpi_pending: 'കിട്ടാനുള്ള ബാക്കി',
            kpi_expenses: 'നൽകിയ ചെലവുകൾ',
            kpi_cash_balance: 'പണ നീക്കിയിരിപ്പ്',
            tab_summary: 'സംഗ്രഹം',
            tab_harvest: 'വിളവ് ചേർക്കുക',
            tab_sale: 'വിൽപ്പന ചേർക്കുക',
            tab_payment: 'വരവ് ചേർക്കുക',
            tab_expense: 'ചെലവ് ചേർക്കുക',
            tab_stock_use: 'ഉപയോഗം / നഷ്ടം',
            tab_records: 'രേഖകൾ',
            summary_heading: 'വിള & സീസൺ സംഗ്രഹം',
            accounting_note: 'വിൽക്കാത്ത വിളയും കൂലിയില്ലാത്ത കുടുംബ അധ്വാനവും കണക്കിൽ ഉൾപ്പെടുത്തിയിട്ടില്ല.',
            harvest_heading: 'വിളവെടുപ്പ് രേഖപ്പെടുത്തുക',
            sale_heading: 'വിൽപ്പന രേഖപ്പെടുത്തുക',
            payment_heading: 'വാങ്ങുന്നയാളിൽ നിന്നുള്ള വരവ്',
            expense_heading: 'നൽകിയ ചെലവ് രേഖപ്പെടുത്തുക',
            stock_use_heading: 'സ്വന്തം ഉപയോഗം അല്ലെങ്കിൽ നഷ്ടം',
            records_heading: 'രേഖകളുടെ പട്ടിക',
            lbl_crop: 'വിള',
            lbl_season: 'സീസൺ',
            lbl_plot_optional: 'നിലം / പ്ലോട്ട് (ഐച്ഛികം)',
            no_plot: 'പ്രത്യേക പ്ലോട്ട് ഇല്ല',
            lbl_date: 'തീയതി',
            lbl_quantity: 'അളവ്',
            lbl_unit: 'യൂണിറ്റ്',
            lbl_buyer_optional: 'വാങ്ങുന്നയാളുടെ പേര് (ഐച്ഛികം)',
            lbl_price_per_unit: 'ഒരു യൂണിറ്റിനുള്ള വില (₹)',
            lbl_which_sale: 'ഏത് വിൽപ്പന (ബാക്കി തുക)',
            lbl_amount_inr: 'തുക (₹)',
            lbl_payment_method: 'പണമടയ്ക്കൽ രീതി',
            lbl_note_optional: 'കുറിപ്പ് (ഐച്ഛികം)',
            lbl_expense_category: 'ചെലവ് വിഭാഗം',
            lbl_use_type: 'തരം',
            lbl_reason: 'കാരണം',
            lbl_filter_type: 'തരം',
            lbl_filter_status: 'നില',
            lbl_filter_crop: 'വിള തിരയുക',
            use_own_use: 'സ്വന്തം ഉപയോഗം (വീട് / വിത്ത്)',
            use_loss: 'വിള നഷ്ടം / കേടുപാട്',
            btn_save_harvest: 'വിളവ് സേവ് ചെയ്യുക',
            btn_save_sale: 'വിൽപ്പന സേവ് ചെയ്യുക',
            btn_save_payment: 'വരവ് സേവ് ചെയ്യുക',
            btn_save_expense: 'ചെലവ് സേവ് ചെയ്യുക',
            btn_save_stock_use: 'ഉപയോഗം / നഷ്ടം സേവ് ചെയ്യുക',
            btn_fill_pending: 'ബാക്കി തുക നിറയ്ക്കുക',
            btn_cancel_entry: 'രേഖ റദ്ദാക്കുക',
            btn_confirm_cancel: 'റദ്ദാക്കൽ സ്ഥിരീകരിക്കുക',
            btn_keep_entry: 'സൂക്ഷിക്കുക',
            cancel_reason_placeholder: 'റദ്ദാക്കാനുള്ള കാരണം എഴുതുക (കുറഞ്ഞത് 3 അക്ഷരങ്ങൾ)',
            avail_stock_label: 'തിരഞ്ഞെടുത്ത വിള/സീസണിൽ ലഭ്യമായ സ്റ്റോക്ക്:',
            sale_amount_label: 'വിൽപ്പന തുക:',
            kg_conv_guide: '1 ക്വിന്റൽ = 100 കിലോ | 1 ടൺ = 1,000 കിലോ',
            empty_summary: 'ഇതുവരെ രേഖകളില്ല. മുകളിൽ "വിളവ് ചേർക്കുക" അമർത്തുക.',
            empty_records: 'പൊരുത്തമുള്ള രേഖകൾ ഒന്നുമില്ല.',
            no_pending_sales: 'ബാക്കി തുകയുള്ള സജീവ വിൽപ്പനകൾ ഇല്ല.',
            stat_harvested: 'വിളവെടുപ്പ്',
            stat_sold: 'വിറ്റത്',
            stat_own_use: 'സ്വന്തം ഉപയോഗം',
            stat_loss: 'നഷ്ടം',
            stat_stock_left: 'ബാക്കി സ്റ്റോക്ക്',
            stat_sales_amt: 'വിൽപ്പന തുക',
            stat_received: 'ലഭിച്ച തുക',
            stat_pending: 'കിട്ടാനുള്ള തുക',
            stat_expenses: 'ചെലവുകൾ',
            stat_cash_balance: 'പണ നീക്കിയിരിപ്പ്',
            stat_sales_minus_exp: 'വിൽപ്പന കുറയ്ക്കൽ ചെലവ്',
            badge_harvest: 'വിളവ്',
            badge_sale: 'വിൽപ്പന',
            badge_payment: 'വരവ്',
            badge_expense: 'ചെലവ്',
            badge_own_use: 'ഉപയോഗം',
            badge_loss: 'നഷ്ടം',
            status_active: 'സജീവം',
            status_cancelled: 'റദ്ദാക്കി',
            filter_all_types: 'എല്ലാ തരങ്ങളും',
            filter_all_status: 'എല്ലാ നിലകളും',
            saved_ok: 'വിജയകരമായി സേവ് ചെയ്തു.',
            dedup_ok: 'ഇതിനകം സേവ് ചെയ്തിട്ടുണ്ട്.',
            cancelled_ok: 'രേഖ റദ്ദാക്കി.',
            err_required: 'ആവശ്യമായ എല്ലാ വിവരങ്ങളും നൽകുക.',
            err_cancel_reason: 'റദ്ദാക്കാനുള്ള കാരണം നൽകുക (കുറഞ്ഞത് 3 അക്ഷരങ്ങൾ).',
            err_no_pending_sale: 'ബാക്കി തുകയുള്ള വിൽപ്പന തിരഞ്ഞെടുക്കുക.',
            saving: 'സേവ് ചെയ്യുന്നു...',
            seasons: { 'Kharif': 'ഖാരിഫ്', 'Rabi': 'റാബി', 'Summer': 'വേനൽ', 'Zaid': 'സൈദ്', 'Whole Year': 'വർഷം മുഴുവൻ' },
            units: { kg: 'കിലോ (kg)', quintal: 'ക്വിന്റൽ (100 കിലോ)', tonne: 'ടൺ (1,000 കിലോ)' },
            methods: { cash: 'പണം', upi: 'UPI', bank_transfer: 'ബാങ്ക് ട്രാൻസ്ഫർ', cheque: 'ചെക്ക്', mandi_settlement: 'മണ്ഡി തീർപ്പാക്കൽ' },
            categories: {
                'Seeds': 'വിത്തുകൾ', 'Fertilizers': 'വളങ്ങൾ', 'Pesticides': 'കീടനാശിനി', 'Labour': 'കൂലി',
                'Machinery': 'യന്ത്രങ്ങൾ', 'Irrigation': 'ജലസേചനം', 'Land rent': 'ഭൂമി വാടക',
                'Transportation': 'ഗതാഗതം', 'Marketing charges': 'മാർക്കറ്റ് ഫീസ്', 'Other expenses': 'മറ്റ് ചെലവുകൾ'
            }
        },
        mr: {
            hero_title: 'शेतकरी खाते',
            hero_sub: 'पीक आणि हंगामनिहाय सोपा हिशोब: कापणी, विक्री, मिळालेले पैसे, खर्च, घरगुती वापर/नुकसान आणि अचूक शिल्लक साठा नोंदवा.',
            back_dashboard: 'डॅशबोर्डवर परत जा',
            refresh: 'रिफ्रेश',
            auth_title: 'शेतकरी खाते उघडण्यासाठी कृपया लॉग इन करा',
            auth_desc: 'तुमची कापणी, विक्री, देयके आणि खर्च तुमच्या खात्यात सुरक्षित राहतात.',
            auth_btn: 'लॉग इनवर जा',
            kpi_harvested: 'एकूण कापणी',
            kpi_stock_left: 'शिल्लक साठा',
            kpi_sales_amt: 'विक्री रक्कम',
            kpi_pending: 'येणे बाकी',
            kpi_expenses: 'झालेला खर्च',
            kpi_cash_balance: 'रोख शिल्लक',
            tab_summary: 'सारांश',
            tab_harvest: 'कापणी नोंदवा',
            tab_sale: 'विक्री नोंदवा',
            tab_payment: 'जमा पैसे नोंदवा',
            tab_expense: 'खर्च नोंदवा',
            tab_stock_use: 'वापर / नुकसान',
            tab_records: 'नोंदींची यादी',
            summary_heading: 'पीक आणि हंगाम सारांश',
            accounting_note: 'न विकलेले पीक आणि कुटुंबाचे बिनपगारी श्रम या हिशोबात मोजलेले नाहीत.',
            harvest_heading: 'कापणी नोंदवा',
            sale_heading: 'विक्री नोंदवा',
            payment_heading: 'खरेदीदाराकडून आलेले पैसे',
            expense_heading: 'केलेला खर्च नोंदवा',
            stock_use_heading: 'घरगुती वापर किंवा नुकसान नोंदवा',
            records_heading: 'नोंदींचा इतिहास',
            lbl_crop: 'पीक',
            lbl_season: 'हंगाम',
            lbl_plot_optional: 'शेत / प्लॉट (ऐच्छिक)',
            no_plot: 'ठराविक प्लॉट नाही',
            lbl_date: 'तारीख',
            lbl_quantity: 'प्रमाण',
            lbl_unit: 'एकक',
            lbl_buyer_optional: 'खरेदीदाराचे नाव (ऐच्छिक)',
            lbl_price_per_unit: 'प्रति एकक दर (₹)',
            lbl_which_sale: 'कोणती विक्री (बाकी रक्कम)',
            lbl_amount_inr: 'रक्कम (₹)',
            lbl_payment_method: 'पैसे मिळण्याचे माध्यम',
            lbl_note_optional: 'टीप (ऐच्छिक)',
            lbl_expense_category: 'खर्चाचा प्रकार (दिलेला)',
            lbl_use_type: 'प्रकार',
            lbl_reason: 'कारण',
            lbl_filter_type: 'नोंद प्रकार',
            lbl_filter_status: 'स्थिती',
            lbl_filter_crop: 'पीक शोधा',
            use_own_use: 'घरगुती वापर (घर / बियाणे)',
            use_loss: 'पीक नुकसान / नासाडी',
            btn_save_harvest: 'कापणी जतन करा',
            btn_save_sale: 'विक्री जतन करा',
            btn_save_payment: 'जमा पैसे जतन करा',
            btn_save_expense: 'खर्च जतन करा',
            btn_save_stock_use: 'वापर / नुकसान जतन करा',
            btn_fill_pending: 'पूर्ण बाकी रक्कम भरा',
            btn_cancel_entry: 'नोंद रद्द करा',
            btn_confirm_cancel: 'रद्द निश्चित करा',
            btn_keep_entry: 'ठेवा',
            cancel_reason_placeholder: 'रद्द करण्याचे कारण लिहा (किमान 3 अक्षरे)',
            avail_stock_label: 'निवडलेल्या पीक/हंगामाचा उपलब्ध साठा:',
            sale_amount_label: 'विक्री रक्कम:',
            kg_conv_guide: '1 क्विंटल = 100 किलो | 1 टन = 1,000 किलो',
            empty_summary: 'अद्याप नोंदी नाहीत. वर "कापणी नोंदवा" दाबा.',
            empty_records: 'जुळणाऱ्या नोंदी सापडल्या नाहीत.',
            no_pending_sales: 'बाकी रक्कम असलेली सक्रिय विक्री नाही.',
            stat_harvested: 'कापणी',
            stat_sold: 'विक्री',
            stat_own_use: 'घरगुती वापर',
            stat_loss: 'नुकसान',
            stat_stock_left: 'शिल्लक साठा',
            stat_sales_amt: 'विक्री रक्कम',
            stat_received: 'मिळालेले पैसे',
            stat_pending: 'येणे बाकी',
            stat_expenses: 'खर्च',
            stat_cash_balance: 'रोख शिल्लक',
            stat_sales_minus_exp: 'विक्री वजा खर्च',
            badge_harvest: 'कापणी',
            badge_sale: 'विक्री',
            badge_payment: 'जमा पैसे',
            badge_expense: 'खर्च',
            badge_own_use: 'वापर',
            badge_loss: 'नुकसान',
            status_active: 'सक्रिय',
            status_cancelled: 'रद्द',
            filter_all_types: 'सर्व प्रकार',
            filter_all_status: 'सर्व स्थिती',
            saved_ok: 'यशस्वीरित्या जतन झाले.',
            dedup_ok: 'आधीच जतन झाले आहे (दुहेरी नोंद टाळली).',
            cancelled_ok: 'नोंद रद्द करण्यात आली.',
            err_required: 'कृपया सर्व आवश्यक माहिती भरा.',
            err_cancel_reason: 'कृपया रद्द करण्याचे कारण लिहा (किमान 3 अक्षरे).',
            err_no_pending_sale: 'कृपया येणे बाकी असलेली विक्री निवडा.',
            saving: 'जतन होत आहे...',
            seasons: { 'Kharif': 'खरीप', 'Rabi': 'रब्बी', 'Summer': 'उन्हाळी', 'Zaid': 'झायद', 'Whole Year': 'संपूर्ण वर्ष' },
            units: { kg: 'किलो (kg)', quintal: 'क्विंटल (100 किलो)', tonne: 'टन (1,000 किलो)' },
            methods: { cash: 'रोख', upi: 'UPI', bank_transfer: 'बँक ट्रान्सफर', cheque: 'चेक', mandi_settlement: 'बाजार समिती हिशोब' },
            categories: {
                'Seeds': 'बियाणे', 'Fertilizers': 'खते', 'Pesticides': 'कीटकनाशके', 'Labour': 'मजुरी',
                'Machinery': 'यंत्रसामग्री', 'Irrigation': 'सिंचन', 'Land rent': 'जमीन भाडे',
                'Transportation': 'वाहतूक', 'Marketing charges': 'बाजार खर्च', 'Other expenses': 'इतर खर्च'
            }
        }
    };

    const state = {
        activeTab: 'summary',
        options: {
            plots: [],
            availableStocks: [],
            seasons: ['Kharif', 'Rabi', 'Summer', 'Zaid', 'Whole Year'],
            units: ['kg', 'quintal', 'tonne'],
            useTypes: ['own_use', 'loss'],
            paymentMethods: ['cash', 'upi', 'bank_transfer', 'cheque', 'mandi_settlement'],
            expenseCategories: ['Seeds', 'Fertilizers', 'Pesticides', 'Labour', 'Machinery', 'Irrigation', 'Land rent', 'Transportation', 'Marketing charges', 'Other expenses']
        },
        records: { harvests: [], sales: [], payments: [], expenses: [], stockUses: [] },
        summary: { rows: [], totals: null },
        txIds: {
            harvest: null,
            sale: null,
            payment: null,
            expense: null,
            stock_use: null
        },
        submitting: {}
    };

    function newUuid() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    }

    function langCode() {
        const l = (typeof window.getAppLanguage === 'function' ? window.getAppLanguage() : localStorage.getItem('krishiLang')) || 'en';
        return FA_I18N[l] ? l : 'en';
    }

    function tr(key) {
        const dict = FA_I18N[langCode()] || FA_I18N.en;
        return dict[key] !== undefined ? dict[key] : (FA_I18N.en[key] !== undefined ? FA_I18N.en[key] : key);
    }

    function trGroup(group, key) {
        const dict = FA_I18N[langCode()] || FA_I18N.en;
        if (dict[group] && dict[group][key]) return dict[group][key];
        if (FA_I18N.en[group] && FA_I18N.en[group][key]) return FA_I18N.en[group][key];
        return key;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fmtNum(val, decimals = 2) {
        const n = Number(val || 0);
        if (!Number.isFinite(n)) return (0).toFixed(decimals);
        return n.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    }

    function fmtInr(val) {
        const n = Number(val || 0);
        const prefix = n < 0 ? '-₹' : '₹';
        return `${prefix}${fmtNum(Math.abs(n), 2)}`;
    }

    function fmtDate(d) {
        if (!d) return '—';
        return String(d).slice(0, 10);
    }

    function todayIso() {
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    function showBanner(type, message) {
        const el = document.getElementById('faBanner');
        const txt = document.getElementById('faBannerText');
        const icon = document.getElementById('faBannerIcon');
        if (!el || !txt || !icon) return;
        el.className = `fa-banner is-visible ${type === 'error' ? 'is-error' : 'is-success'}`;
        icon.className = type === 'error' ? 'fas fa-circle-exclamation' : 'fas fa-circle-check';
        txt.textContent = message;
    }

    function clearBanner() {
        const el = document.getElementById('faBanner');
        if (el) el.className = 'fa-banner';
    }

    function authHeaders() {
        const token = localStorage.getItem('token');
        return {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        };
    }

    async function apiRequest(path, options = {}) {
        const apiRoot = (typeof window !== 'undefined' && window.API_BASE_URL) ? window.API_BASE_URL : '/api';
        const resp = await fetch(`${apiRoot}/farm-accounts${path}`, {
            ...options,
            headers: {
                ...authHeaders(),
                ...(options.headers || {})
            }
        });
        let data = {};
        try {
            data = await resp.json();
        } catch (_) {
            data = {};
        }
        if (resp.status === 401) {
            toggleAuthGate(true);
            throw new Error(data.error || 'Authentication required.');
        }
        if (!resp.ok || data.success === false) {
            throw new Error(data.error || `Request failed (${resp.status})`);
        }
        return data;
    }

    function toggleAuthGate(showAuth) {
        const gate = document.getElementById('faAuthGate');
        const content = document.getElementById('faAppContent');
        if (gate) gate.style.display = showAuth ? 'block' : 'none';
        if (content) content.style.display = showAuth ? 'none' : 'block';
    }

    function resetDraftTxId(kind) {
        state.txIds[kind] = newUuid();
    }

    function ensureDraftTxId(kind) {
        if (!state.txIds[kind]) state.txIds[kind] = newUuid();
        return state.txIds[kind];
    }

    function setActiveTab(tab) {
        state.activeTab = tab;
        document.querySelectorAll('.fa-tab-btn').forEach(btn => {
            const on = btn.dataset.tab === tab;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        document.querySelectorAll('.fa-panel').forEach(panel => {
            panel.classList.toggle('active', panel.id === `panel-${tab}`);
        });
    }

    function findAvailableStockKg(cropName, season) {
        const cKey = String(cropName || '').trim().toLowerCase();
        if (!cKey || !season) return null;
        const found = (state.options.availableStocks || []).find(
            s => String(s.crop_key || s.crop_name || '').toLowerCase() === cKey && s.season === season
        );
        return found ? Number(found.stock_left_kg || 0) : 0;
    }

    function updateSalePreview() {
        const crop = document.getElementById('sCrop')?.value;
        const season = document.getElementById('sSeason')?.value;
        const qty = Number(document.getElementById('sQty')?.value || 0);
        const unit = document.getElementById('sUnit')?.value || 'quintal';
        const price = Number(document.getElementById('sPrice')?.value || 0);
        const availKg = findAvailableStockKg(crop, season);
        const availEl = document.getElementById('sStockAvailLabel');
        const amtEl = document.getElementById('sAmountPreview');

        if (availEl) {
            availEl.textContent = availKg === null
                ? `${tr('avail_stock_label')} —`
                : `${tr('avail_stock_label')} ${fmtNum(availKg, 3)} kg (${fmtNum(availKg / 100, 2)} qtl)`;
        }
        if (amtEl) {
            const total = qty > 0 && price > 0 ? qty * price : 0;
            const kg = qty > 0 ? qty * (UNIT_KG[unit] || 1) : 0;
            amtEl.textContent = `${tr('sale_amount_label')} ${fmtInr(total)} (${fmtNum(kg, 3)} kg)`;
        }
    }

    function updateUsePreview() {
        const crop = document.getElementById('uCrop')?.value;
        const season = document.getElementById('uSeason')?.value;
        const qty = Number(document.getElementById('uQty')?.value || 0);
        const unit = document.getElementById('uUnit')?.value || 'kg';
        const availKg = findAvailableStockKg(crop, season);
        const availEl = document.getElementById('uStockAvailLabel');
        const kgEl = document.getElementById('uKgPreview');
        if (availEl) {
            availEl.textContent = availKg === null
                ? `${tr('avail_stock_label')} —`
                : `${tr('avail_stock_label')} ${fmtNum(availKg, 3)} kg (${fmtNum(availKg / 100, 2)} qtl)`;
        }
        if (kgEl) {
            const kg = qty > 0 ? qty * (UNIT_KG[unit] || 1) : 0;
            kgEl.textContent = `${fmtNum(kg, 3)} kg`;
        }
    }

    function updateHarvestKgHint() {
        const qty = Number(document.getElementById('hQty')?.value || 0);
        const unit = document.getElementById('hUnit')?.value || 'quintal';
        const el = document.getElementById('hKgHint');
        if (!el) return;
        if (qty > 0) {
            el.textContent = `${fmtNum(qty * (UNIT_KG[unit] || 1), 3)} kg (${tr('kg_conv_guide')})`;
        } else {
            el.textContent = tr('kg_conv_guide');
        }
    }

    function populateSelects() {
        const { seasons, units, paymentMethods, expenseCategories, plots } = state.options;

        ['hSeason', 'sSeason', 'eSeason', 'uSeason'].forEach(id => {
            const sel = document.getElementById(id);
            if (!sel) return;
            const prev = sel.value || 'Kharif';
            sel.innerHTML = seasons.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(trGroup('seasons', s))}</option>`).join('');
            if (seasons.includes(prev)) sel.value = prev;
        });

        ['hUnit', 'sUnit', 'uUnit'].forEach((id, idx) => {
            const sel = document.getElementById(id);
            if (!sel) return;
            const defaultUnit = id === 'uUnit' ? 'kg' : 'quintal';
            const prev = sel.value || defaultUnit;
            sel.innerHTML = units.map(u => `<option value="${escapeHtml(u)}">${escapeHtml(trGroup('units', u))}</option>`).join('');
            if (units.includes(prev)) sel.value = prev;
        });

        const hPlot = document.getElementById('hPlot');
        if (hPlot) {
            const prev = hPlot.value;
            const opts = [`<option value="">${escapeHtml(tr('no_plot'))}</option>`];
            (plots || []).forEach(p => {
                const label = [p.name, p.crop_name ? `(${p.crop_name})` : ''].filter(Boolean).join(' ');
                opts.push(`<option value="${escapeHtml(p.id)}">${escapeHtml(label)}</option>`);
            });
            hPlot.innerHTML = opts.join('');
            if (prev) hPlot.value = prev;
        }

        const pMethod = document.getElementById('pMethod');
        if (pMethod) {
            const prev = pMethod.value || 'cash';
            pMethod.innerHTML = paymentMethods.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(trGroup('methods', m))}</option>`).join('');
            if (paymentMethods.includes(prev)) pMethod.value = prev;
        }

        const eCat = document.getElementById('eCategory');
        if (eCat) {
            const prev = eCat.value || 'Seeds';
            eCat.innerHTML = expenseCategories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(trGroup('categories', c))}</option>`).join('');
            if (expenseCategories.includes(prev)) eCat.value = prev;
        }

        const fType = document.getElementById('fType');
        if (fType) {
            const prev = fType.value;
            fType.innerHTML = [
                `<option value="">${escapeHtml(tr('filter_all_types'))}</option>`,
                `<option value="harvest">${escapeHtml(tr('badge_harvest'))}</option>`,
                `<option value="sale">${escapeHtml(tr('badge_sale'))}</option>`,
                `<option value="payment">${escapeHtml(tr('badge_payment'))}</option>`,
                `<option value="expense">${escapeHtml(tr('badge_expense'))}</option>`,
                `<option value="stock_use">${escapeHtml(tr('badge_own_use'))} / ${escapeHtml(tr('badge_loss'))}</option>`
            ].join('');
            fType.value = prev || '';
        }

        const fStatus = document.getElementById('fStatus');
        if (fStatus) {
            const prev = fStatus.value;
            fStatus.innerHTML = [
                `<option value="">${escapeHtml(tr('filter_all_status'))}</option>`,
                `<option value="active">${escapeHtml(tr('status_active'))}</option>`,
                `<option value="cancelled">${escapeHtml(tr('status_cancelled'))}</option>`
            ].join('');
            fStatus.value = prev || '';
        }
    }

    function populatePendingSalesDropdown() {
        const sel = document.getElementById('pSaleId');
        if (!sel) return;
        const prev = sel.value;
        const pendingSales = (state.records.sales || []).filter(s => s.status === 'active' && Number(s.pending_inr || 0) > 0);
        if (!pendingSales.length) {
            sel.innerHTML = `<option value="">${escapeHtml(tr('no_pending_sales'))}</option>`;
            return;
        }
        sel.innerHTML = pendingSales.map(s => {
            const buyer = s.buyer_name ? ` • ${s.buyer_name}` : '';
            const label = `${s.crop_name} (${trGroup('seasons', s.season)}) • ${fmtDate(s.sale_date)}${buyer} • ${tr('stat_pending')}: ${fmtInr(s.pending_inr)}`;
            return `<option value="${escapeHtml(s.id)}" data-pending="${escapeHtml(s.pending_inr)}">${escapeHtml(label)}</option>`;
        }).join('');
        if (prev && pendingSales.some(s => String(s.id) === String(prev))) {
            sel.value = prev;
        }
    }

    function renderStockChips(containerId, cropInputId, seasonInputId, onPick) {
        const box = document.getElementById(containerId);
        if (!box) return;
        const positive = (state.options.availableStocks || []).filter(s => Number(s.stock_left_kg || 0) > 0);
        if (!positive.length) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = positive.map(s => {
            const qtl = fmtNum(Number(s.stock_left_kg) / 100, 2);
            return `<button type="button" class="fa-stock-chip" data-crop="${escapeHtml(s.crop_name)}" data-season="${escapeHtml(s.season)}">
                <i class="fas fa-seedling"></i>
                <span>${escapeHtml(s.crop_name)} (${escapeHtml(trGroup('seasons', s.season))}): ${escapeHtml(qtl)} qtl</span>
            </button>`;
        }).join('');

        box.querySelectorAll('.fa-stock-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                const cEl = document.getElementById(cropInputId);
                const sEl = document.getElementById(seasonInputId);
                if (cEl) cEl.value = btn.dataset.crop || '';
                if (sEl) sEl.value = btn.dataset.season || 'Kharif';
                box.querySelectorAll('.fa-stock-chip').forEach(x => x.classList.remove('is-selected'));
                btn.classList.add('is-selected');
                onPick();
            });
        });
    }

    function renderKpisAndSummary() {
        const t = state.summary.totals || {
            harvested_kg: 0, stock_left_kg: 0, sales_amount_inr: 0,
            money_pending_inr: 0, expenses_inr: 0, cash_balance_inr: 0
        };
        const setTxt = (id, v) => {
            const el = document.getElementById(id);
            if (el) el.textContent = v;
        };
        setTxt('faKpiHarvestedVal', `${fmtNum(t.harvested_kg, 3)} kg`);
        setTxt('faKpiStockLeftVal', `${fmtNum(t.stock_left_kg, 3)} kg`);
        setTxt('faKpiSalesAmtVal', fmtInr(t.sales_amount_inr));
        setTxt('faKpiPendingVal', fmtInr(t.money_pending_inr));
        setTxt('faKpiExpensesVal', fmtInr(t.expenses_inr));

        const cashEl = document.getElementById('faKpiCashBalVal');
        if (cashEl) {
            const cashNum = Number(t.cash_balance_inr || 0);
            cashEl.textContent = fmtInr(cashNum);
            cashEl.classList.toggle('is-positive', cashNum > 0);
            cashEl.classList.toggle('is-negative', cashNum < 0);
        }

        const wrap = document.getElementById('faSummaryCards');
        if (!wrap) return;
        const rows = state.summary.rows || [];
        if (!rows.length) {
            wrap.innerHTML = `<div class="fa-empty-state"><i class="fas fa-seedling" style="font-size:2rem;color:var(--primary);display:block;margin-bottom:0.5rem;"></i>${escapeHtml(tr('empty_summary'))}</div>`;
            return;
        }

        wrap.innerHTML = rows.map(r => {
            const cashCls = Number(r.cash_balance_inr) < 0 ? 'color:#dc2626;' : 'color:#16a34a;';
            return `
            <article class="fa-summary-card">
                <div class="fa-summary-card-head">
                    <div class="fa-summary-crop">${escapeHtml(r.crop_name)}</div>
                    <span class="fa-season-pill">${escapeHtml(trGroup('seasons', r.season))}</span>
                </div>
                <div class="fa-stat-rows">
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_harvested'))}</div><div class="fa-stat-cell-val">${fmtNum(r.harvested_kg, 3)} kg</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_sold'))}</div><div class="fa-stat-cell-val">${fmtNum(r.sold_kg, 3)} kg</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_own_use'))} / ${escapeHtml(tr('stat_loss'))}</div><div class="fa-stat-cell-val">${fmtNum(r.own_use_kg, 3)} / ${fmtNum(r.loss_kg, 3)} kg</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_stock_left'))}</div><div class="fa-stat-cell-val" style="color:#16a34a;">${fmtNum(r.stock_left_kg, 3)} kg</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_sales_amt'))}</div><div class="fa-stat-cell-val">${fmtInr(r.sales_amount_inr)}</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_received'))}</div><div class="fa-stat-cell-val">${fmtInr(r.money_received_inr)}</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_pending'))}</div><div class="fa-stat-cell-val" style="color:#d97706;">${fmtInr(r.money_pending_inr)}</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_expenses'))}</div><div class="fa-stat-cell-val">${fmtInr(r.expenses_inr)}</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_cash_balance'))}</div><div class="fa-stat-cell-val" style="${cashCls}">${fmtInr(r.cash_balance_inr)}</div></div>
                    <div class="fa-stat-cell"><div class="fa-stat-cell-label">${escapeHtml(tr('stat_sales_minus_exp'))}</div><div class="fa-stat-cell-val">${fmtInr(r.sales_minus_expenses_inr)}</div></div>
                </div>
            </article>`;
        }).join('');
    }

    function normalizeRecordsForFeed() {
        const typeFilter = document.getElementById('fType')?.value || '';
        const statusFilter = document.getElementById('fStatus')?.value || '';
        const cropQuery = (document.getElementById('fCrop')?.value || '').trim().toLowerCase();

        const items = [];
        (state.records.harvests || []).forEach(r => items.push({
            recordType: 'harvest', id: r.id, date: fmtDate(r.harvest_date), createdAt: r.created_at,
            crop: r.crop_name, season: r.season, status: r.status, cancelReason: r.cancel_reason,
            badge: tr('badge_harvest'),
            headline: `${fmtNum(r.input_quantity, 3)} ${r.input_unit} (${fmtNum(r.quantity_kg, 3)} kg)`,
            meta: r.plot_name ? `${tr('lbl_plot_optional')}: ${r.plot_name} • ${tr('stat_stock_left')}: ${fmtNum(r.stock_left_kg, 3)} kg`
                              : `${tr('stat_stock_left')}: ${fmtNum(r.stock_left_kg, 3)} kg`
        }));

        (state.records.sales || []).forEach(r => {
            const allocSummary = Array.isArray(r.allocations) && r.allocations.length
                ? `FIFO: ${r.allocations.map(a => `${fmtDate(a.harvest_date)} (${fmtNum(a.allocated_kg, 1)} kg)`).join(', ')}`
                : '';
            items.push({
                recordType: 'sale', id: r.id, date: fmtDate(r.sale_date), createdAt: r.created_at,
                crop: r.crop_name, season: r.season, status: r.status, cancelReason: r.cancel_reason,
                badge: tr('badge_sale'),
                headline: fmtInr(r.sale_amount_inr),
                meta: [
                    `${fmtNum(r.input_quantity, 3)} ${r.input_unit} @ ${fmtInr(r.price_per_unit)}/${r.input_unit}`,
                    r.buyer_name ? `${r.buyer_name}` : '',
                    `${tr('stat_received')}: ${fmtInr(r.paid_inr)} | ${tr('stat_pending')}: ${fmtInr(r.pending_inr)}`,
                    allocSummary
                ].filter(Boolean).join(' • ')
            });
        });

        (state.records.payments || []).forEach(r => items.push({
            recordType: 'payment', id: r.id, date: fmtDate(r.payment_date), createdAt: r.created_at,
            crop: r.crop_name, season: r.season, status: r.status, cancelReason: r.cancel_reason,
            badge: tr('badge_payment'),
            headline: fmtInr(r.amount_inr),
            meta: [
                `${trGroup('methods', r.method)}`,
                r.buyer_name ? `${r.buyer_name}` : '',
                r.note ? `${r.note}` : ''
            ].filter(Boolean).join(' • ')
        }));

        (state.records.expenses || []).forEach(r => items.push({
            recordType: 'expense', id: r.id, date: fmtDate(r.expense_date), createdAt: r.created_at,
            crop: r.crop_name, season: r.season, status: r.status, cancelReason: r.cancel_reason,
            badge: tr('badge_expense'),
            headline: fmtInr(r.amount_inr),
            meta: [
                trGroup('categories', r.category),
                r.note ? `${r.note}` : ''
            ].filter(Boolean).join(' • ')
        }));

        (state.records.stockUses || []).forEach(r => items.push({
            recordType: 'stock_use', id: r.id, date: fmtDate(r.use_date), createdAt: r.created_at,
            crop: r.crop_name, season: r.season, status: r.status, cancelReason: r.cancel_reason,
            badge: r.use_type === 'loss' ? tr('badge_loss') : tr('badge_own_use'),
            headline: `${fmtNum(r.input_quantity, 3)} ${r.input_unit} (${fmtNum(r.quantity_kg, 3)} kg)`,
            meta: r.reason || ''
        }));

        return items
            .filter(it => (!typeFilter || it.recordType === typeFilter))
            .filter(it => (!statusFilter || it.status === statusFilter))
            .filter(it => (!cropQuery || String(it.crop || '').toLowerCase().includes(cropQuery)))
            .sort((a, b) => {
                if (b.date !== a.date) return b.date.localeCompare(a.date);
                return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
            });
    }

    function renderRecordsList() {
        const container = document.getElementById('faRecordsList');
        if (!container) return;
        const list = normalizeRecordsForFeed();
        if (!list.length) {
            container.innerHTML = `<div class="fa-empty-state">${escapeHtml(tr('empty_records'))}</div>`;
            return;
        }

        container.innerHTML = list.map(it => {
            const isCancelled = it.status === 'cancelled';
            const cardKey = `${it.recordType}-${it.id}`;
            return `
            <article class="fa-record-card ${isCancelled ? 'is-cancelled' : ''}" data-record-key="${escapeHtml(cardKey)}">
                <div class="fa-record-top">
                    <div class="fa-badges-wrap">
                        <span class="fa-type-badge">${escapeHtml(it.badge)}</span>
                        <span class="fa-status-badge ${isCancelled ? 'cancelled' : 'active'}">${escapeHtml(isCancelled ? tr('status_cancelled') : tr('status_active'))}</span>
                        <strong>${escapeHtml(it.crop || '')}</strong>
                        <span class="fa-season-pill">${escapeHtml(trGroup('seasons', it.season || ''))}</span>
                    </div>
                    <div class="fa-record-amount">${escapeHtml(it.headline)}</div>
                </div>
                <div class="fa-record-meta">
                    <div><i class="far fa-calendar"></i> ${escapeHtml(it.date)}${it.meta ? ` • ${escapeHtml(it.meta)}` : ''}</div>
                    ${isCancelled && it.cancelReason ? `<div style="color:#dc2626;margin-top:0.25rem;"><i class="fas fa-ban"></i> ${escapeHtml(it.cancelReason)}</div>` : ''}
                </div>
                ${!isCancelled ? `
                <div class="fa-record-actions">
                    <button type="button" class="fa-cancel-open-btn" data-action="open-cancel" data-type="${escapeHtml(it.recordType)}" data-id="${escapeHtml(it.id)}">
                        <i class="fas fa-xmark"></i> ${escapeHtml(tr('btn_cancel_entry'))}
                    </button>
                </div>
                <div class="fa-cancel-box" id="cancelBox-${escapeHtml(cardKey)}" style="display:none;">
                    <input type="text" class="fa-input fa-cancel-reason-input" id="cancelReason-${escapeHtml(cardKey)}" placeholder="${escapeHtml(tr('cancel_reason_placeholder'))}" minlength="3">
                    <div class="fa-cancel-box-actions">
                        <button type="button" class="fa-btn-danger" data-action="confirm-cancel" data-type="${escapeHtml(it.recordType)}" data-id="${escapeHtml(it.id)}">${escapeHtml(tr('btn_confirm_cancel'))}</button>
                        <button type="button" class="fa-btn-secondary" data-action="close-cancel" data-type="${escapeHtml(it.recordType)}" data-id="${escapeHtml(it.id)}">${escapeHtml(tr('btn_keep_entry'))}</button>
                    </div>
                </div>` : ''}
            </article>`;
        }).join('');
    }

    function applyTranslationsToPage() {
        const setText = (id, key) => {
            const el = document.getElementById(id);
            if (el) el.textContent = tr(key);
        };
        setText('faHeroTitle', 'hero_title');
        setText('faHeroSub', 'hero_sub');
        setText('faBackDashboardLabel', 'back_dashboard');
        setText('faRefreshLabel', 'refresh');
        setText('faAuthGateTitle', 'auth_title');
        setText('faAuthGateDesc', 'auth_desc');
        setText('faAuthGateBtn', 'auth_btn');
        setText('faKpiHarvestedLbl', 'kpi_harvested');
        setText('faKpiStockLeftLbl', 'kpi_stock_left');
        setText('faKpiSalesAmtLbl', 'kpi_sales_amt');
        setText('faKpiPendingLbl', 'kpi_pending');
        setText('faKpiExpensesLbl', 'kpi_expenses');
        setText('faKpiCashBalLbl', 'kpi_cash_balance');
        setText('faAccountingNoteText', 'accounting_note');

        document.querySelectorAll('[data-fa-t]').forEach(el => {
            const k = el.getAttribute('data-fa-t');
            if (k) el.textContent = tr(k);
        });

        populateSelects();
        populatePendingSalesDropdown();
        renderStockChips('faSaleStockChips', 'sCrop', 'sSeason', updateSalePreview);
        renderStockChips('faUseStockChips', 'uCrop', 'uSeason', updateUsePreview);
        updateHarvestKgHint();
        updateSalePreview();
        updateUsePreview();
        renderKpisAndSummary();
        renderRecordsList();
    }

    async function loadAllData() {
        const token = localStorage.getItem('token');
        if (!token) {
            toggleAuthGate(true);
            return;
        }
        toggleAuthGate(false);

        const [opts, recs, sum] = await Promise.all([
            apiRequest('/options'),
            apiRequest('/records'),
            apiRequest('/summary')
        ]);

        state.options = {
            plots: opts.plots || [],
            availableStocks: opts.availableStocks || [],
            seasons: opts.seasons || state.options.seasons,
            units: opts.units || state.options.units,
            useTypes: opts.useTypes || state.options.useTypes,
            paymentMethods: opts.paymentMethods || state.options.paymentMethods,
            expenseCategories: opts.expenseCategories || state.options.expenseCategories
        };
        state.records = {
            harvests: recs.harvests || [],
            sales: recs.sales || [],
            payments: recs.payments || [],
            expenses: recs.expenses || [],
            stockUses: recs.stockUses || []
        };
        state.summary = {
            rows: sum.rows || [],
            totals: sum.totals || null
        };

        applyTranslationsToPage();
    }

    async function handleSubmit(kind, btnId, endpoint, buildPayload, onReset) {
        if (state.submitting[kind]) return;
        clearBanner();
        const btn = document.getElementById(btnId);
        const origHtml = btn ? btn.innerHTML : '';

        let payload;
        try {
            payload = buildPayload();
        } catch (valErr) {
            showBanner('error', valErr.message || tr('err_required'));
            return;
        }

        payload.clientTxId = ensureDraftTxId(kind);
        state.submitting[kind] = true;
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> <span>${escapeHtml(tr('saving'))}</span>`;
        }

        try {
            const res = await apiRequest(endpoint, {
                method: 'POST',
                body: JSON.stringify(payload)
            });
            resetDraftTxId(kind);
            if (typeof onReset === 'function') onReset();
            await loadAllData();
            showBanner('success', res.deduplicated ? tr('dedup_ok') : tr('saved_ok'));
            setActiveTab('summary');
        } catch (err) {
            showBanner('error', err.message || tr('err_required'));
        } finally {
            state.submitting[kind] = false;
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = origHtml;
            }
        }
    }

    function wireForms() {
        const dToday = todayIso();
        ['hDate', 'sDate', 'pDate', 'eDate', 'uDate'].forEach(id => {
            const el = document.getElementById(id);
            if (el && !el.value) el.value = dToday;
        });

        Object.keys(state.txIds).forEach(k => resetDraftTxId(k));

        const bindDraftInvalidate = (formId, kind) => {
            const f = document.getElementById(formId);
            if (!f) return;
            f.addEventListener('input', () => resetDraftTxId(kind));
            f.addEventListener('change', () => resetDraftTxId(kind));
        };

        bindDraftInvalidate('faHarvestForm', 'harvest');
        bindDraftInvalidate('faSaleForm', 'sale');
        bindDraftInvalidate('faPaymentForm', 'payment');
        bindDraftInvalidate('faExpenseForm', 'expense');
        bindDraftInvalidate('faUseForm', 'stock_use');

        document.getElementById('hQty')?.addEventListener('input', updateHarvestKgHint);
        document.getElementById('hUnit')?.addEventListener('change', updateHarvestKgHint);

        ['sCrop', 'sSeason', 'sQty', 'sUnit', 'sPrice'].forEach(id => {
            const el = document.getElementById(id);
            el?.addEventListener('input', updateSalePreview);
            el?.addEventListener('change', updateSalePreview);
        });

        ['uCrop', 'uSeason', 'uQty', 'uUnit'].forEach(id => {
            const el = document.getElementById(id);
            el?.addEventListener('input', updateUsePreview);
            el?.addEventListener('change', updateUsePreview);
        });

        document.querySelectorAll('.fa-toggle-choice[data-use-type]').forEach(btn => {
            btn.addEventListener('click', () => {
                const v = btn.dataset.useType || 'own_use';
                document.getElementById('uType').value = v;
                document.querySelectorAll('.fa-toggle-choice[data-use-type]').forEach(b => b.classList.toggle('active', b === btn));
                resetDraftTxId('stock_use');
            });
        });

        document.getElementById('pFillPendingBtn')?.addEventListener('click', () => {
            const sel = document.getElementById('pSaleId');
            const opt = sel && sel.options[sel.selectedIndex];
            const pend = opt?.dataset?.pending;
            const amtEl = document.getElementById('pAmount');
            if (amtEl && pend) {
                amtEl.value = pend;
                resetDraftTxId('payment');
            }
        });

        document.getElementById('faHarvestForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            handleSubmit('harvest', 'hSubmitBtn', '/harvests', () => {
                const cropName = document.getElementById('hCrop').value.trim();
                const season = document.getElementById('hSeason').value;
                const plotId = document.getElementById('hPlot').value || null;
                const harvestDate = document.getElementById('hDate').value;
                const quantity = document.getElementById('hQty').value;
                const unit = document.getElementById('hUnit').value;
                if (!cropName || !season || !harvestDate || !quantity) throw new Error(tr('err_required'));
                return { cropName, season, plotId, harvestDate, quantity, unit };
            }, () => {
                document.getElementById('hQty').value = '';
            });
        });

        document.getElementById('faSaleForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            handleSubmit('sale', 'sSubmitBtn', '/sales', () => {
                const cropName = document.getElementById('sCrop').value.trim();
                const season = document.getElementById('sSeason').value;
                const saleDate = document.getElementById('sDate').value;
                const quantity = document.getElementById('sQty').value;
                const unit = document.getElementById('sUnit').value;
                const pricePerUnit = document.getElementById('sPrice').value;
                const buyerName = document.getElementById('sBuyer').value.trim() || null;
                if (!cropName || !season || !saleDate || !quantity || !pricePerUnit) throw new Error(tr('err_required'));
                return { cropName, season, saleDate, quantity, unit, pricePerUnit, buyerName };
            }, () => {
                document.getElementById('sQty').value = '';
                document.getElementById('sPrice').value = '';
                document.getElementById('sBuyer').value = '';
            });
        });

        document.getElementById('faPaymentForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            handleSubmit('payment', 'pSubmitBtn', '/payments', () => {
                const saleId = document.getElementById('pSaleId').value;
                const amountInr = document.getElementById('pAmount').value;
                const paymentDate = document.getElementById('pDate').value;
                const method = document.getElementById('pMethod').value;
                const note = document.getElementById('pNote').value.trim() || null;
                if (!saleId) throw new Error(tr('err_no_pending_sale'));
                if (!amountInr || !paymentDate || !method) throw new Error(tr('err_required'));
                return { saleId, amountInr, paymentDate, method, note };
            }, () => {
                document.getElementById('pAmount').value = '';
                document.getElementById('pNote').value = '';
            });
        });

        document.getElementById('faExpenseForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            handleSubmit('expense', 'eSubmitBtn', '/expenses', () => {
                const category = document.getElementById('eCategory').value;
                const amountInr = document.getElementById('eAmount').value;
                const cropName = document.getElementById('eCrop').value.trim();
                const season = document.getElementById('eSeason').value;
                const expenseDate = document.getElementById('eDate').value;
                const note = document.getElementById('eNote').value.trim() || null;
                if (!category || !amountInr || !cropName || !season || !expenseDate) throw new Error(tr('err_required'));
                return { category, amountInr, cropName, season, expenseDate, note };
            }, () => {
                document.getElementById('eAmount').value = '';
                document.getElementById('eNote').value = '';
            });
        });

        document.getElementById('faUseForm')?.addEventListener('submit', (e) => {
            e.preventDefault();
            handleSubmit('stock_use', 'uSubmitBtn', '/stock-uses', () => {
                const useType = document.getElementById('uType').value;
                const cropName = document.getElementById('uCrop').value.trim();
                const season = document.getElementById('uSeason').value;
                const quantity = document.getElementById('uQty').value;
                const unit = document.getElementById('uUnit').value;
                const useDate = document.getElementById('uDate').value;
                const reason = document.getElementById('uReason').value.trim();
                if (!useType || !cropName || !season || !quantity || !useDate || !reason) throw new Error(tr('err_required'));
                return { useType, cropName, season, quantity, unit, useDate, reason };
            }, () => {
                document.getElementById('uQty').value = '';
                document.getElementById('uReason').value = '';
            });
        });
    }

    function wireRecordsActions() {
        ['fType', 'fStatus'].forEach(id => {
            document.getElementById(id)?.addEventListener('change', renderRecordsList);
        });
        document.getElementById('fCrop')?.addEventListener('input', renderRecordsList);

        document.getElementById('faRecordsList')?.addEventListener('click', async (e) => {
            const btn = e.target.closest('button[data-action]');
            if (!btn) return;
            const action = btn.dataset.action;
            const type = btn.dataset.type;
            const id = btn.dataset.id;
            const key = `${type}-${id}`;
            const box = document.getElementById(`cancelBox-${key}`);

            if (action === 'open-cancel') {
                clearBanner();
                if (box) box.style.display = 'flex';
                const inp = document.getElementById(`cancelReason-${key}`);
                if (inp) inp.focus();
                return;
            }
            if (action === 'close-cancel') {
                if (box) box.style.display = 'none';
                return;
            }
            if (action === 'confirm-cancel') {
                clearBanner();
                const inp = document.getElementById(`cancelReason-${key}`);
                const cancelReason = (inp ? inp.value : '').trim();
                if (cancelReason.length < 3) {
                    showBanner('error', tr('err_cancel_reason'));
                    return;
                }
                btn.disabled = true;
                try {
                    await apiRequest(`/${encodeURIComponent(type)}/${encodeURIComponent(id)}/cancel`, {
                        method: 'POST',
                        body: JSON.stringify({ cancelReason, cancelTxId: newUuid() })
                    });
                    await loadAllData();
                    showBanner('success', tr('cancelled_ok'));
                } catch (err) {
                    showBanner('error', err.message || tr('err_required'));
                } finally {
                    btn.disabled = false;
                }
            }
        });
    }

    function initPage() {
        document.querySelectorAll('.fa-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                clearBanner();
                setActiveTab(btn.dataset.tab || 'summary');
            });
        });

        document.getElementById('faRefreshBtn')?.addEventListener('click', () => {
            clearBanner();
            loadAllData().catch(err => showBanner('error', err.message));
        });

        window.addEventListener('krishi:languageChanged', () => {
            applyTranslationsToPage();
        });

        wireForms();
        wireRecordsActions();
        applyTranslationsToPage();
        loadAllData().catch(err => showBanner('error', err.message));
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initPage);
    } else {
        initPage();
    }
})(window, document);
