import {COUNTRY_CODES,countryLabel,type LocationDeclaration} from '../../shared/declared-area';
import {useExperience} from '../lib/experience';
const countries=[...COUNTRY_CODES].map(code=>({code,name:countryLabel(code)})).sort((a,b)=>a.name.localeCompare(b.name));
const field='w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-canvas)] p-2.5 text-sm text-[var(--color-ink)]';
export function DeclaredAreaFields({value,onChange,disabled=false}:{value:LocationDeclaration;onChange:(value:LocationDeclaration)=>void;disabled?:boolean}){
 const {t}=useExperience();
 return <fieldset disabled={disabled} className="space-y-3 rounded-xl border border-[var(--color-line)] p-4">
  <legend className="px-1 text-sm font-semibold">{t('Your location')}</legend>
  <p className="text-xs text-[var(--color-ink-secondary)]">{t('Enter your country, city or district, and neighbourhood. Only authorized administrators can see this information. Do not enter your street or home address.')}</p>
  <label className="block space-y-1 text-sm"><span>{t('Country')}</span><select required className={field} value={value.countryCode} onChange={e=>onChange({...value,countryCode:e.target.value})}><option value="">{t('Select country')}</option>{countries.map(c=><option value={c.code} key={c.code}>{c.name}</option>)}</select></label>
  <label className="block space-y-1 text-sm"><span>{t('City / District')}</span><input required className={field} maxLength={60} value={value.district} onChange={e=>onChange({...value,district:e.target.value})} placeholder="Dhaka / London" autoComplete="off"/></label>
  <label className="block space-y-1 text-sm"><span>{t('Area / Neighbourhood')}</span><input required className={field} maxLength={60} value={value.area} onChange={e=>onChange({...value,area:e.target.value})} placeholder="Mugda / Forest Gate" autoComplete="off"/></label>
 </fieldset>;
}
