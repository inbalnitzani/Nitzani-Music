import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "../supabaseClient";
import { useAuth } from "../hooks/useAuth";
import { exportUsageReportPDF } from "../utils/exportUsageReportPDF";

export interface PriceRow {
    id: number;
    license_type: string;   // "עלילתי" or "דוקומנטרי"
    media_type: string;     // e.g. "פסטיבלים"
    territory: string;      // e.g. "ישראל"
    level_1: number;
    level_2: number;
    level_3: number;
    level_4: number;
    extra_minute: number; // ACUM's price for each minute past four
    vat_amount?: number;  // old name of extra_minute, until the rename reaches every database
}

type PriceTable = PriceRow[];

const SERVICE_FEE = 1.5;
// The duration menu offers 1 to 5 minutes. Older versions counted seconds (default 60),
// and browsers may still have that saved, which priced 60 minutes while showing "up to a minute".
const DURATIONS = [1, 2, 3, 4, 5];
const validDuration = (value: unknown) => (DURATIONS.includes(Number(value)) ? Number(value) : 1);

const CalculatorPage: React.FC = () => {

    const { t } = useTranslation();
    const [productionType, setProductionType] = useState("עלילתי");
    const [media, setMedia] = useState("");
    const [territory, setTerritory] = useState("");
    const [duration, setDuration] = useState(1);
    const [result, setResult] = useState<null | { total: number }>(null);
    const [name, setName] = useState("");
    const [priceTable, setPriceTable] = useState<PriceTable>([]);
    const { user, isVisitor } = useAuth();
    // Visitors have no account, so the calculator asks for their contact details.
    // Kept in this browser only, so they don't retype them next time.
    const [contact, setContact] = useState<{ name: string; email: string; phone: string; company: string }>(() => {
        try {
            return { name: '', email: '', phone: '', company: '', ...JSON.parse(localStorage.getItem('calcContact') ?? '{}') };
        } catch {
            return { name: '', email: '', phone: '', company: '' };
        }
    });
    useEffect(() => {
        localStorage.setItem('calcContact', JSON.stringify(contact));
    }, [contact]);
    const updateContact = (field: keyof typeof contact) =>
        (e: React.ChangeEvent<HTMLInputElement>) => setContact(c => ({ ...c, [field]: e.target.value }));

    // set price table
    const fetchPriceTable = async () => {
        try {
            const { data, error } = await supabase.from('price_table').select('*');
            if (error) {
                console.error('Error fetching price table:', error);
            } else {
                setPriceTable(data as unknown as PriceTable);
            }
        } catch (error) {
            console.error('Error fetching price table:', error);
        }
    }
    useEffect(() => {
        const saved = localStorage.getItem('calcState');
        if (saved) {
          const s = JSON.parse(saved);
          setProductionType(s.productionType ?? "עלילתי");
          setMedia(s.media ?? "");
          setTerritory(s.territory ?? "");
          setDuration(validDuration(s.duration));
          setName(s.name ?? "");
          setResult(s.result ?? null);
        }
      }, []);
      
      useEffect(() => {
        const state = { productionType, media, territory, duration, name, result };
        localStorage.setItem('calcState', JSON.stringify(state));
      }, [productionType, media, territory, duration, name, result]);

    // fetch price table
    useEffect(() => {
        fetchPriceTable();
    }, []);

    // calculate price
    const handleCalculate = async () => {
        if (!productionType || !media || !territory || !name || !duration) {
            alert("יש למלא את כל השדות");
            return;
        }
        if (isVisitor && (!contact.name.trim() || !/^\S+@\S+\.\S+$/.test(contact.email.trim()))) {
            alert(t('calculator.contact_required'));
            return;
        }
        const row = priceTable.find(
            row =>
                row.license_type === productionType &&
                row.media_type === media &&
                row.territory === territory
        );
        if (!row) return;

        let base = 0;
        if (!DURATIONS.includes(duration)) return;
        if (duration < 5) {
            base = row[`level_${duration}` as keyof PriceRow] as number;
        } else {
            base = row.level_4 + (duration - 4) * (row.extra_minute ?? row.vat_amount ?? 0);
        }
        const total = base * SERVICE_FEE;
        setResult({ total });
        const log = {
            name: isVisitor ? contact.name.trim() : user?.user_metadata.full_name,
            email: isVisitor ? contact.email.trim() : user?.user_metadata.email,
            phone: isVisitor ? contact.phone.trim() : user?.user_metadata.phone,
            company: isVisitor ? contact.company.trim() : user?.user_metadata.company,
            composition_name: name,
            production_type: productionType,
            media: media,
            territory: territory,
            usage_duration_seconds: duration,
            total: total
        };
        const { error: insertError } = await supabase
            .from('calc_logs')
            .insert(log)
        if (insertError)
            throw new Error('Failed to create log');

        await exportUsageReportPDF(
            [log],
            ["name", "company", "composition_name", "media", "production_type", "usage_duration_seconds", "territory", "total"],
            {
              name: "שם משתמש",
              company: "חברה",
              composition_name: "שם היצירה",
              media: "מדיה",
              production_type: "סוג הפקה",
              usage_duration_seconds: "משך שימוש (דקות)",
              territory: "טריטוריה",
              total: "מחיר"
            },
            `דו"ח שימוש - ${log.name}`
          );
          
    };

    const mediaOptions = Array.from(
        new Set(
            priceTable
                .filter(row => row.license_type === productionType)
                .map(row => row.media_type)
        )
    );

    const territoryOptions = priceTable.length
        ? Array.from(
            new Set(
                priceTable
                    .filter(row => row.license_type === productionType && row.media_type === media)
                    .map(row => row.territory)
            )
        )
        : [];

    return (
        <div className="max-w-xl mx-auto py-8 px-4 text-right rtl">
            <div className="bg-white shadow-lg rounded-xl p-6 sm:p-10 space-y-6 border border-gray-100">

                <h1 className="text-xl sm:text-2xl font-bold text-gray-800 mb-6 text-center">
                    {t('calculator.title')}
                </h1>
                {/* work name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('calculator.work_name')}</label>
                        <input type="text" value={name} onChange={e => setName(e.target.value)} className="input-base w-full" />
                    </div>
                    {/* production type */}
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('calculator.production_type')}
                        </label>
                        <select
                            value={productionType}
                            onChange={e => {
                                const newProductionType = e.target.value;
                                setProductionType(newProductionType);
                                const newMediaOptions = Array.from(
                                    new Set(
                                        priceTable
                                            .filter(row => row.license_type === newProductionType)
                                            .map(row => row.media_type)
                                    )
                                );
                                setMedia(newMediaOptions[0] || "");
                                setTerritory("");
                            }}
                            className="select-base w-full"
                        >
                            <option value="עלילתי">{t('calculator.עלילתי')}</option>
                            <option value="דוקומנטרי">{t('calculator.דוקומנטרי')}</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('calculator.media')}
                        </label>
                        <select
                            value={media}
                            onChange={e => setMedia(e.target.value)}
                            className="select-base w-full"
                        >
                            <option value="">{t('calculator.select_media')}</option>
                            {mediaOptions.map(media => (
                                <option key={media} value={media}>{t(`calculator.${media}`, { defaultValue: media })}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('calculator.territory')}
                        </label>
                        <select
                            value={territory}
                            onChange={e => setTerritory(e.target.value)}
                            className="select-base w-full"
                            disabled={!media}
                        >
                            <option value="">{t('calculator.select_territory')}</option>
                            {territoryOptions.map(territory => (
                                <option key={territory} value={territory}>{t(`calculator.${territory}`, { defaultValue: territory })}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            {t('calculator.duration')}
                        </label>
                        <select
                            value={duration}
                            onChange={e => setDuration(validDuration(e.target.value))}
                            className="select-base w-full"
                        >
                            <option value="1">{t('calculator.duration_1')}</option>
                            <option value="2">{t('calculator.duration_2')}</option>
                            <option value="3">{t('calculator.duration_3')}</option>
                            <option value="4">{t('calculator.duration_4')}</option>
                            <option value="5">{t('calculator.duration_5')}</option>
                        </select>
                    </div>
                </div>
                {isVisitor && (
                    <fieldset className="border-t border-gray-100 pt-6">
                        <legend className="text-sm font-semibold text-gray-800 mb-3">{t('calculator.contact_title')}</legend>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label htmlFor="calc-name" className="block text-sm font-medium text-gray-700 mb-1">{t('calculator.contact_name')} *</label>
                                <input id="calc-name" type="text" autoComplete="name" required value={contact.name} onChange={updateContact('name')} className="input-base w-full" />
                            </div>
                            <div>
                                <label htmlFor="calc-email" className="block text-sm font-medium text-gray-700 mb-1">{t('calculator.contact_email')} *</label>
                                <input id="calc-email" type="email" autoComplete="email" required value={contact.email} onChange={updateContact('email')} className="input-base w-full" dir="ltr" />
                            </div>
                            <div>
                                <label htmlFor="calc-phone" className="block text-sm font-medium text-gray-700 mb-1">{t('calculator.contact_phone')}</label>
                                <input id="calc-phone" type="tel" autoComplete="tel" value={contact.phone} onChange={updateContact('phone')} className="input-base w-full" dir="ltr" />
                            </div>
                            <div>
                                <label htmlFor="calc-company" className="block text-sm font-medium text-gray-700 mb-1">{t('calculator.contact_company')}</label>
                                <input id="calc-company" type="text" autoComplete="organization" value={contact.company} onChange={updateContact('company')} className="input-base w-full" />
                            </div>
                        </div>
                        {/* Privacy notice at the point of collection (Privacy Protection Law, section 11) */}
                        <p className="mt-3 text-xs leading-relaxed text-gray-500">
                            {t('calculator.contact_notice')}{' '}
                            <Link to="/privacy" className="underline hover:text-[var(--color-primary)]">{t('legal.privacy_link')}</Link>
                        </p>
                    </fieldset>
                )}
                <div className="flex justify-center mt-6">
                    <button
                        onClick={handleCalculate}
                        className="btn btn-primary"
                    >
                        {t('calculator.calculate')}
                    </button>
                </div>
                {result && (
                    <div className="mt-8 bg-[var(--color-primary-light)] border border-[#f9c9cd] rounded-xl p-6 text-center">
                        <p className="text-xl font-semibold text-[var(--color-primary-dark)] mb-2">
                            {t('calculator.result', { price: result.total })}
                        </p>
                    </div>
                )}
                {media === "חבילת בסיס" && (
                    <div className="mt-4 bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-gray-800">
                        <p className="font-semibold mb-1">{t('calculator.media_explanation_title')}</p>
                        <p>{t('calculator.media_explanation')}</p>
                    </div>
                )}
            </div>

        </div>
    );
};

export default CalculatorPage;