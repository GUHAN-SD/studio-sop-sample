# 📸 Studio CRM — Complete Project Roadmap & Step-by-Step Guide (Tanglish)

இந்த Document-ல் உங்கள் **Studio CRM** ப்ராஜெக்ட் ஆரம்பம் முதல் முடிவு வரை (A to Z) எப்படி வேலை செய்கிறது, ஒரு Photography / Videography Studio வைத்திருப்பவர்கள் இதை தினமும் எப்படிப் பயன்படுத்துவார்கள், மற்றும் **2 முழுமையான Real-World Examples** உடன் எந்தெந்த இடத்தில் என்னென்ன Input கொடுக்க வேண்டும் என்பது தெளிவாகக் கொடுக்கப்பட்டுள்ளது.

---

## 🗺️ Part 1: Complete Studio CRM Workflow Roadmap (End-to-End Flow)

ஒரு கஸ்டமர் உங்களைத் தொடர்பு கொள்வது முதல், ஆல்பம் & வீடியோ டெலிவரி செய்து கணக்கு முடிப்பது வரை இந்த CRM 6 முக்கிய நிலைகளில் (Stages) வேலை செய்கிறது:

```mermaid
flowchart TD
    A["1. LEADS & SALES\n(Google Sheet / Meta / Manual Lead varuthu)"] --> B["Telecaller Call panni pesuranga\n(7-Stage Pipeline: New -> Awareness -> Interested)"]
    B --> C["Quotation / Proposal அனுப்புறோம்\n(Client Link open panni Accept panranga + Advance Pay panranga)"]
    C --> D["2. PROJECT MANAGEMENT\n(Lead -> Active Project-aa convert aaguthu)"]
    D --> E["Events, Crew Roles (Photographer/Drone), Deliverables & Tasks Assign panrom"]
    E --> F["3. PRODUCTION (Shoot Day)\n(Shoot Calendar + Auto WhatsApp Reminders D-5, D-3, D-1)"]
    F --> G["Shoot mudinjathum Crew Raw Data (Hard Disk / Drive) Handover panranga"]
    G --> H["4. POST-PRODUCTION\n(Editors-ku Task poguthu -> Photo Selection -> Album Design & Video Edit)"]
    H --> I["Client Proofing & Corrections -> Printing Press Order"]
    I --> J["5. FINANCE & DELIVERY\n(Final Payment Collect -> Google Drive Release -> P&L Profit Calculation)"]
```

---

## 🧭 Part 2: எல்லா Sections-ம் எதற்குப் பயன்படுகிறது & எப்படிப் பயன்படுத்துவது? (Zero Sections Missed)

### 🏠 0. DASHBOARD ([`/dashboard`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/dashboard/page.tsx))
- **எதற்குப் பயன்படுகிறது?** ஸ்டுடியோ ஓனர் காலையில் ஆபீஸ் வந்ததும் பார்க்கும் முதல் பக்கம். இன்றைய நிலை என்ன என்பதை ஒரே இடத்தில் காட்டும்.
- **எப்படிப் பயன்படுத்துவது?**
  - **KPI Cards:** மொத்தம் எத்தனை Active Projects உள்ளது, எவ்வளவு Payment வர வேண்டியுள்ளது (Pending Due), எத்தனை புது Leads வந்துள்ளது என்பதைப் பார்க்கலாம்.
  - **Action Alerts:** எந்த ஷூட்டுக்கு இன்னும் கேமராமேன் போடவில்லை (Needs Crew), எந்த எடிட்டருக்கு இன்னும் Raw Footage தரவில்லை, எந்த கஸ்டமர் பேமெண்ட் பாக்கி வைத்துள்ளார் என்பதை கிளிக் செய்து நேராக அந்தப் பக்கத்திற்குப் போகலாம்.

---

### 📞 1. LEADS & SALES (லீட்ஸ் மற்றும் விற்பனைப் பகுதி)

#### 1.1 All Leads ([`/lead-list`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/lead-list/page.tsx)) & Fetch from Google Sheet ([`/lead-list/sources`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/lead-list/sources/page.tsx))
- **எதற்குப் பயன்படுகிறது?** ஸ்டுடியோவுக்கு வரும் எல்லா விசாரணைகளையும் (Enquiries) ஒரே இடத்தில் சேமித்து, கஸ்டமரிடம் பேசி புக்கிங் ஆக்குவதற்கு.
- **எப்படிப் பயன்படுத்துவது?**
  1. **Fetch from Sheet:** Google Sheet லிங்கைக் கொடுத்து, Sheet 1 (அல்லது All Tabs) கொடுத்து 12 ஃபீல்டுகளையும் Map செய்து **Sync** தட்டினால் எல்லா லீட்களும் உள்ளே வந்துவிடும்.
  2. **Campaign Filter:** மேலே உள்ள `Campaign:` பட்டன்களைத் தட்டி எந்த விளம்பரத்திலிருந்து (e.g., `Meta Ads Wedding Special`) லீட் வந்தது எனப் பிரிக்கலாம்.
  3. **7-Stage Pipeline:** ஒவ்வொரு லீடையும் அதன் நிலைக்கு ஏற்ப மாற்றலாம்:
     - `New Lead`: புதுசா வந்த கஸ்டமர்.
     - `Awareness`: கால் பண்ணிப் பேசியாச்சு, விவரம் சொல்லியாச்சு.
     - `Interested`: கொட்டேஷன் (Quotation) அனுப்பியாச்சு, கஸ்டமர் ஆர்வமாக இருக்கிறார்.
     - `Waiting`: கஸ்டமர் வீட்டில் கேட்டுச் சொல்கிறேன் என வெயிட்டிங்கில் இருக்கிறார்.
     - `Not Interested`: பட்ஜெட் செட் ஆகவில்லை அல்லது வேறு ஸ்டுடியோ பார்த்துவிட்டார் (Lost reason-உடன்).
     - `Booked`: அட்வான்ஸ் வாங்கி புக்கிங் உறுதியானது.
     - `Complete`: புராஜெக்ட் முடிந்தது.

#### 1.2 Source Sub-Menus (`Meta Ads`, `Google Ads`, `Website`, `Manual`, `Referral`)
- **எதற்குப் பயன்படுகிறது?**
  - **Meta Ads (`/lead-list?source=meta`):** Instagram & Facebook விளம்பரம் மூலம் வந்த லீட்ஸ் மட்டும் பார்க்க.
  - **Google Ads (`/lead-list?source=google`):** Google Search & Google Sheet மூலம் வந்த லீட்ஸ் மட்டும் பார்க்க.
  - **Website (`/lead-list?source=website`):** உங்கள் ஸ்டுடியோ வெப்சைட் Inquiry Page வழியாக வந்த லீட்ஸ்.
  - **Manual (`/lead-list?source=manual`):** நேரில் (Walk-in) அல்லது போனில் வந்த கஸ்டமரை `+ Add Lead` தட்டி நீங்களே சேர்ப்பது.
  - **Referral (`/lead-list?source=referral`):** பழைய கஸ்டமர் அல்லது தெரிந்தவர்கள் சிபாரிசு (Refer) செய்த லீட்ஸ்.

#### 1.3 Quotations / Proposals ([`/proposals`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/proposals/page.tsx))
- **எதற்குப் பயன்படுகிறது?** கஸ்டமருக்கு ஈவென்ட் வாரியாக கேமராமேன், ஆல்பம், வீடியோ என அழகான டிஜிட்டல் கொட்டேஷன் (Quotation PDF / Link) உருவாக்கி WhatsApp-ல் அனுப்ப.
- **எப்படிப் பயன்படுத்துவது?**
  - `+ New Proposal` கிளிக் செய்து கஸ்டமர் பெயர், ஈவென்ட்கள் (e.g., Reception, Muhurtham), தேவையான கேமராமேன் (Traditional Photo, Candid Video, Drone), ஆல்பம் ஷீட்கள் தேர்வு செய்து அனுப்பலாம்.
  - கஸ்டமர் அந்த லிங்கை ஓப்பன் செய்து கையெழுத்திட்டு **Accept** செய்யலாம்.

#### 1.4 Sales Reports ([`/sales-reports`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/sales-reports/page.tsx))
- **எதற்குப் பயன்படுகிறது?** எந்த சோர்ஸ் (Meta vs Google vs Referral) அதிக புக்கிங் தருகிறது, Conversion Rate எவ்வளவு என்பதை גרாஃப் மூலம் பார்க்க.

---

### 📁 2. PROJECT MANAGEMENT (புராஜெக்ட் நிர்வாகப் பகுதி)

#### 2.1 Projects ([`/projects`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/projects/page.tsx) & [`/projects/new`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/projects/new/page.tsx))
- **எதற்குப் பயன்படுகிறது?** அட்வான்ஸ் கொடுத்த கஸ்டமரின் முழு கல்யாண/நிகழ்ச்சி வேலைகளையும் 6-Step Wizard மூலம் நிர்வகிக்க.
- **எப்படிப் பயன்படுத்துவது?**
  - ஒரு புராஜெக்ட்டிற்குள் சென்றால் 7 Tabs இருக்கும்:
    1. **Overview:** புராஜெக்ட் சுருக்கம் & நிலை.
    2. **Shoots & Crew:** எந்த ஈவென்ட்டுக்கு எந்த போட்டோகிராபர் போகிறார்.
    3. **Equipment:** என்னென்ன கேமரா, லென்ஸ், டிரோன் எடுத்துச் செல்ல வேண்டும்.
    4. **Deliverables & Post:** என்னென்ன ஆல்பம்/வீடியோ கொடுக்க வேண்டும்.
    5. **Money & Expenses:** பேமெண்ட் தவணைகள் (Schedule) மற்றும் ஷூட் செலவுகள்.
    6. **Contract:** கஸ்டமர் அக்ரிமெண்ட் லிங்க்.
    7. **Messages:** கஸ்டமருக்கும் டீமுக்கும் போன WhatsApp மெசேஜ்கள்.

#### 2.2 Event Manager ([`/event-manager`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/event-manager/page.tsx))
- **எதற்குப் பயன்படுகிறது?** உங்கள் ஸ்டுடியோ எடுக்கும் நிகழ்ச்சிகளின் வகைகள் (Wedding, Pre-wedding, Birthday, Baby Shower, Puberty Ceremony, Corporate) மற்றும் அதற்கு டீஃபால்ட்டாக என்னென்ன கேமராமேன் தேவை என்ற Template-ஐ செட் செய்ய.

#### 2.3 Task Manager ([`/task-manager`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/task-manager/page.tsx))
- **எதற்குப் பயன்படுகிறது?** ஸ்டுடியோவில் உள்ள அனைத்து வேலைகளையும் (Shoot Tasks, Editing Tasks, Follow-up Tasks) யாருக்குக் கொடுத்திருக்கிறோம், எது முடிந்தது, எது பெண்டிங் எனப் பார்க்க.

#### 2.4 Team Management ([`/team`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/team/page.tsx))
- **எதற்குப் பயன்படுகிறது?** உங்கள் ஸ்டுடியோ ஆட்கள் (In-house Staff) மற்றும் வெளியில் இருந்து வரும் Freelancers (Photographers, Videographers, Drone Pilots, Editors, Telecallers) அனைவரையும் சேர்க்க மற்றும் அவர்களின் சம்பளம்/Payout நிர்ணயிக்க.

#### 2.5 Deliverables Management ([`/deliverables`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/deliverables/page.tsx))
- **எதற்குப் பயன்படுகிறது?** கஸ்டமர்களுக்குக் கொடுக்க வேண்டிய ஆல்பம், பென் டிரைவ், ஃபிரேம்கள், வீடியோக்கள் எந்த நிலையில் உள்ளது என டிராக் செய்ய.

#### 2.6 Terms & Conditions ([`/terms`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/terms/page.tsx))
- **எதற்குப் பயன்படுகிறது?** கொட்டேஷன் மற்றும் கான்ட்ராக்டில் கீழே வரும் விதிமுறைகளை (e.g., "50% Advance non-refundable", "Raw data given after full payment") எடிட் செய்து வைத்துக்கொள்ள.

---

### 🎥 3. PRODUCTION (ஷூட்டிங் மற்றும் களப் பணி)

#### 3.1 Shoot Calendar ([`/calendar`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/calendar/page.tsx))
- **எதற்குப் பயன்படுகிறது?** மாத வாரியாக எந்தெந்த தேதியில் என்னென்ன ஷூட் உள்ளது, ஒரே நாளில் 2-3 முகூர்த்தம் வந்தால் யார் எங்கே போகிறார்கள், யார் லீவில் இருக்கிறார்கள் (Calendar Block) எனப் பார்க்க.

#### 3.2 Reminders ([`/reminders`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/reminders/page.tsx))
- **எதற்குப் பயன்படுகிறது?** ஷூட் தேதிக்கு 5 நாள், 3 நாள், 2 நாள், 1 நாள் முன்பும் மற்றும் ஷூட் அன்று காலையிலும் கேமராமேன்களுக்கு தானாகவே (Automated WhatsApp) நினைவூட்டல் மெசேஜ் அனுப்ப.

#### 3.3 Data Hand-over ([`/handover`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/handover/page.tsx))
- **எதற்குப் பயன்படுகிறது?** ஷூட் முடிந்து வந்தவுடன் கேமராமேன் எத்தனை போட்டோஸ், எத்தனை வீடியோஸ், எத்தனை GB டேட்டாவை எந்த Hard Disk அல்லது Google Drive-ல் காப்பி செய்தார் என்பதைப் பதிவு செய்து மேனேஜர் **Verify & Approve** செய்ய.

---

### 🎬 4. POST-PRODUCTION (எடிட்டிங் & ஆல்பம் பிரிண்டிங்)

#### 4.1 Editing Board ([`/post-production`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/post-production/page.tsx))
- **எதற்குப் பயன்படுகிறது?** Raw Data வந்ததும் எடிட்டர்களுக்கு (Photo Colour Edit, Album Design, Traditional Video, Candid Highlight, Retouch) வேலை பிரித்துக் கொடுத்து அதன் முன்னேற்றத்தை (Upcoming → To Edit → Editing → Ready for QC → Done) பார்க்க.

#### 4.2 Client Selections ([`/post-production?tab=selection`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/post-production/page.tsx))
- **எதற்குப் பயன்படுகிறது?** கஸ்டமருக்கு 1,000 போட்டோக்களை ஒரு லிங்க் வழியாக அனுப்பி, ஆல்பத்திற்குத் தேவையான 250 போட்டோக்களை அவர்கள் வீட்டிலிருந்தே செலக்ட் (Select / Favourite) செய்ய வைப்பதற்கு.

#### 4.3 Reviews & Corrections ([`/post-production/reviews`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/post-production/reviews/page.tsx))
- **எதற்குப் பயன்படுகிறது?** டிசைன் செய்த ஆல்பம் ஷீட்களை கஸ்டமருக்கு வாட்டர்மார்க் உடன் அனுப்பி, அவர்கள் எந்தப் பக்கத்தில் என்ன மாற்றம் சொல்கிறார்கள் (e.g., "Sheet 12-ல் பின்னாடி உள்ள நபரை நீக்கவும்") என்பதை கமெண்ட்டாகப் பெற்று எடிட்டர் சரி செய்வதற்கு.

#### 4.4 Album Templates ([`/post-production?tab=templates`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/post-production/page.tsx))
- **எதற்குப் பயன்படுகிறது?** ஆல்பம் சைஸ்கள் (12x36, 12x30), அட்டை வகைகள் (Acrylic, Leather, Metallic) மற்றும் ஷீட் கணக்குகளை செட் செய்து வைக்க.

#### 4.5 Printing ([`/post-production/printing`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/post-production/printing/page.tsx))
- **எதற்குப் பயன்படுகிறது?** கஸ்டமர் ஆல்பத்தை ஓகே செய்த பிறகு, பிரிண்டிங் பிரஸ்ஸுக்கு (Lab) ஆர்டர் கொடுத்து, பிரிண்ட் ஆகி வந்ததும் கஸ்டமரிடம் ஒப்படைப்பதை டிராக் செய்ய.

---

### 💰 5. FINANCE (வரவு செலவு & லாப நஷ்டக் கணக்கு)

- **5.1 Payments & Milestones ([`/payments`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/payments/page.tsx)):** கஸ்டமரிடமிருந்து வந்த Advance, Mid Payment, Final Payment மற்றும் ரசீதுகளை (Receipts) நிர்வகிக்க.
- **5.2 Project Expenses ([`/finance?tab=expenses&scope=project`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/finance/page.tsx)):** ஒரு கல்யாண ஷூட்டுக்காக ஆன பெட்ரோல் செலவு, சாப்பாடு, தங்கும் விடுதி, லென்ஸ் வாடகை ஆகியவற்றைக் குறிக்க.
- **5.3 Overheads ([`/finance?tab=expenses&scope=overhead`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/finance/page.tsx)):** ஸ்டுடியோ வாடகை, கரண்ட் பில், இன்டர்நெட், ஆபீஸ் ஸ்டாஃப் மாதச் சம்பளம் ஆகியவற்றைக் குறிக்க.
- **5.4 Marketing Spend ([`/finance?tab=reports&focus=marketing`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/finance/page.tsx)):** Meta Ads மற்றும் Google Ads-க்கு எவ்வளவு பணம் செலவு செய்தோம், ஒரு லீடுக்கு எவ்வளவு செலவானது (Cost Per Lead) எனப் பார்க்க.
- **5.5 P&L Reports ([`/finance?tab=reports`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/finance/page.tsx)):** மொத்த வருமானம் - (கேமராமேன் சம்பளம் + ஷூட் செலவு + ஆபீஸ் செலவு) = **நிகர லாபம் (Net Profit)** எவ்வளவு எனத் துல்லியமாகக் காட்டும்.

---

### ⚙️ 6. SETTINGS & PORTALS

- **Studio Profile & Branding ([`/settings?tab=brand`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/settings/page.tsx)):** ஸ்டுடியோ பெயர், லோகோ, போன் நம்பர், GST, வங்கி விவரம் மாற்ற.
- **Message Templates ([`/templates`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/templates/page.tsx)):** WhatsApp மற்றும் Email மெசேஜ் வாசகங்களை (தமிழ் & ஆங்கிலம்) எடிட் செய்ய.
- **Integrations ([`/settings?tab=integrations`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/settings/page.tsx)):** WhatsApp API மற்றும் Google Sheets இணைப்புகளை நிர்வகிக்க.
- **Subscription ([`/billing`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/billing/page.tsx)):** ஸ்டுடியோவின் பிளான் மற்றும் ஸ்டோரேஜ் அளவைப் பார்க்க.
- **Activity Log ([`/activity`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/(admin)/activity/page.tsx)):** ஸ்டுடியோவில் யார், எப்போது, எந்த டேட்டாவை மாற்றினார்கள் என்ற முழு வரலாறு.
- **Crew Portal ([`/crew`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/crew/page.tsx)):** கேமராமேன்கள் தங்கள் மொபைலில் ஷூட் விவரம் பார்க்க, செலவு பில் போட, Raw Data லிங்க் அப்லோட் செய்ய.
- **Editor Portal ([`/work`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/work/page.tsx)):** எடிட்டர்கள் தங்களுக்கு வந்த எடிட்டிங் வேலைகளையும் கஸ்டமர் கரெக்ஷன்களையும் பார்த்து முடித்து அப்லோட் செய்ய.
- **Customer Portal ([`/portal`](file:///Users/monika/Downloads/Model%20sop/studio-crm%205/src/app/portal/page.tsx)):** கஸ்டமர் தன் கல்யாண ஆல்பம் ஸ்டேட்டஸ் பார்க்க, பேமெண்ட் கட்ட, ஃபைனல் கூகுள் டிரைவ் லிங்க் டவுன்லோட் செய்ய.

---

## 🎯 Part 3: 2 Complete Step-by-Step Practical Examples (எப்படி Input கொடுக்க வேண்டும்?)

கீழே **2 வெவ்வேறு கஸ்டமர்களுக்கு** ஆரம்பம் முதல் முடிவு வரை (**LEADS & SALES** ➔ **PROJECT MANAGEMENT** ➔ **POST-PRODUCTION**) என்னென்ன Input கொடுக்க வேண்டும் என்று Step-by-Step ஆகக் கொடுக்கப்பட்டுள்ளது.

---

### 🌟 EXAMPLE 1: Grand Wedding Package (Karthik & Revathi — ₹2,20,000)

#### Step A: LEADS & SALES-ல் கொடுக்க வேண்டிய Inputs
1. **Google Sheet Sync (அல்லது Manual Lead Input):**
   - **Menu:** `LEADS & SALES` ➔ `All leads` ➔ `Fetch from Sheet` (அல்லது `+ Add Lead`).
   - **Inputs:**
     - `Customer Name (full_name)`: **Karthik & Revathi**
     - `Customer Phone (phone_number)`: **+91 98430 22001**
     - `Email`: **karthik.revathi@gmail.com**
     - `Location (city)`: **Chennai**
     - `WhatsApp Number`: **+91 98430 22001**
     - `Service / Occasion`: **Wedding**
     - `Event Date`: **2027-02-18**
     - `Campaign Name`: **Meta Ads Wedding Special**
     - `Platform`: **Instagram**
2. **Stage Move 1 (New Lead ➔ Awareness):**
   - லீட் ரோவில் உள்ள **Stage Dropdown**-ஐ கிளிக் செய்து `Awareness` என மாற்றவும்.
   - **Call Log Input:** Outcome = `Connected`, Note = `"Spoke with Karthik. Needs 2 events (Reception + Muhurtham) in Chennai. Requested Gold Package quote."`
3. **Stage Move 2 (Awareness ➔ Interested - Quotation Input):**
   - `Send Quote / Move to Interested` கிளிக் செய்யவும் (அல்லது `Quotations` ➔ `+ New Proposal`).
   - **Quotation Inputs:**
     - **Event 1:** `Grand Reception` | Date: `2027-02-17` | Venue: `Mayor Ramanathan Hall, Chennai`
       - Crew: `Traditional Photographer (1 Full)`, `Traditional Videographer (1 Full)`, `Candid Photographer (1 Full)`, `Candid Videographer (1 Full)`
     - **Event 2:** `Muhurtham` | Date: `2027-02-18` | Venue: `Mayor Ramanathan Hall, Chennai`
       - Crew: `Traditional Photographer (1 Full)`, `Traditional Videographer (1 Full)`, `Candid Photographer (1 Full)`, `Candid Videographer (1 Full)`, `Drone Pilot (1 Single)`
     - **Deliverables:** `2 Luxury Albums (80 Sheets, 12x36)`, `Candid Highlight Film (1)`, `Traditional Full Video (2 Events)`.
     - **Total Quote Amount:** `₹2,20,000` | **Valid Until:** `2026-11-15`.
4. **Stage Move 3 (Interested ➔ Booked - Advance Input):**
   - கஸ்டமர் ஓகே சொன்னதும், Stage-ஐ `Booked` என மாற்றவும்.
   - **Advance Modal Inputs:**
     - `Advance Amount`: **₹66,000** (30%)
     - `Payment Mode`: **UPI**
     - `Reference`: **UTR99887766**

---

#### Step B: PROJECT MANAGEMENT-ல் கொடுக்க வேண்டிய Inputs
1. **Create Project Flow (`Convert to Project` / `/projects/new`):**
   - புக்கிங் ஆன லீடின் நேராக உள்ள **`Create Project`** பட்டனைத் தட்டவும்.
   - **Step 1 (Client & Basic Details):**
     - `Client Name`: **Karthik & Revathi** (Auto-filled)
     - `Project Budget`: **₹2,20,000**
     - `Final Payment Due Rule`: **After editing (before final release)**
   - **Step 2 (Events & Call Time Inputs):**
     - `Event 1`: **Reception** | Date: `2027-02-17` | Call Time: `17:30` | Venue: `Mayor Ramanathan Hall, Chennai`
     - `Event 2`: **Muhurtham** | Date: `2027-02-18` | Call Time: `05:00` | Venue: `Mayor Ramanathan Hall, Chennai`
   - **Step 3 (Crew Assignment Inputs):**
     - Reception & Muhurtham-க்கு ஆட்களைத் தேர்வு செய்யவும்:
       - `Traditional Photographer` ➔ **Karthik Raja** (Payout: ₹6,000)
       - `Traditional Videographer` ➔ **Senthil Kumar** (Payout: ₹6,000)
       - `Candid Photographer` ➔ **Guhan** (Payout: ₹12,000)
       - `Candid Videographer` ➔ **Priya** (Payout: ₹12,000)
       - `Drone Pilot` ➔ **Arun** (Payout: ₹8,000)
       - `Crew Head (Team Leader)` ➔ **Karthik Raja** | `Cash Funding`: **₹3,000** (காலை டிபன்/பெட்ரோல் செலவுக்கு).
   - **Step 4 (Equipment Inputs):**
     - `Sony A7 IV` (Qty: 3), `DJI Mavic 3 Drone` (Qty: 1), `Godox AD600 Lights` (Qty: 2).
   - **Step 5 (Payment Schedule Inputs):**
     - `Advance (30%)`: **₹66,000** (Paid)
     - `Event Day Payment (40%)`: **₹88,000** (Due: `2027-02-17`)
     - `Final Payment (30%)`: **₹66,000** (Due: `2027-03-20`)
   - **Save & Create Project** தட்டினால் புராஜெக்ட் ஆக்டிவ் ஆகிவிடும்!

---

#### Step C: POST-PRODUCTION-ல் கொடுக்க வேண்டிய Inputs
1. **Data Hand-over Input (`/handover`):**
   - ஷூட் முடிந்த மறுநாள் `PRODUCTION` ➔ `Data hand-over` செல்லவும்.
   - **Inputs:**
     - `Project`: **Karthik & Revathi**
     - `Crew Member`: **Karthik Raja & Team**
     - `Mode`: **Hard Disk (HD-12)**
     - `Photos Count`: **2,450 Photos** | `Videos Count`: **85 Clips** | `Total Size`: **310 GB**
     - Status-ஐ **`Approved`** என மாற்றவும்.
2. **Editing Board Task Assignment (`/post-production`):**
   - `POST-PRODUCTION` ➔ `Editing board` செல்லவும்.
   - **Task 1 (Photo Colour Edit):**
     - `Editor`: **Divya S** | `Units`: **25 Batches** | `Due Date`: **2027-02-25** | `Source`: **HD-12**
   - **Task 2 (Client Photo Selection):**
     - `Client selections` டேபிற்குச் சென்று Karthik & Revathi-க்கு Selection Link உருவாக்கி WhatsApp-ல் அனுப்பவும். கஸ்டமர் 250 போட்டோக்களை செலக்ட் செய்வார்.
   - **Task 3 (Album Design - 80 Sheets):**
     - `Editor`: **Divya S** | `Units`: **80 Sheets** | `Due Date`: **2027-03-05** | `Output Link`: Google Drive Proof Link கொடுத்து Status-ஐ **`Ready`** என மாற்றவும்.
   - **Task 4 (Candid Highlight Film):**
     - `Editor`: **Priya** | `Units`: **1 Film** | `Due Date`: **2027-03-08**.
3. **Reviews & Printing Input (`/post-production/reviews` & `/post-production/printing`):**
   - கஸ்டமர் சொன்ன கரெக்ஷன்களை முடித்து எல்லா 80 Sheets-ம் **Approved** ஆனதும், `Printing` பக்கத்திற்குச் சென்று:
     - `Print Lab`: **Canvera / Technova Lab**
     - `Album Size`: **12x36 Luxury Acrylic (80 Sheets)**
     - `Print Cost`: **₹14,500** கொடுத்து `Ordered` ➔ `Received` ➔ `Handed Over` என முடிக்கவும்!

---

### 🌟 EXAMPLE 2: 1st Birthday Event (Vigneshwaran K — ₹45,000)

#### Step A: LEADS & SALES-ல் கொடுக்க வேண்டிய Inputs
1. **Lead Input (`/lead-list`):**
   - `Customer Name`: **Vigneshwaran K**
   - `Customer Phone`: **+91 98430 22003**
   - `Location`: **Madurai**
   - `Service / Occasion`: **1st Birthday**
   - `Event Date`: **2027-02-05**
   - `Campaign Name`: **Meta Ads Birthday Promo**
   - `Platform`: **Facebook**
2. **Awareness & Quotation Input:**
   - கஸ்டமரிடம் பேசி `Awareness` ➔ `Interested`-க்கு மாற்றவும்.
   - **Quotation Input:**
     - `Event`: **1st Birthday Cake Cutting & Dinner** | Date: `2027-02-05` | Venue: `Heritage Madurai`
     - `Crew`: **1 Candid Photographer (Single session)**, **1 Traditional Videographer (Single session)**
     - `Deliverables`: **1 Mini Album (30 Sheets, 12x24)** + **Birthday Highlight Reel (3 mins)** + **All Edited Photos on Drive**.
     - `Quote Amount`: **₹45,000**.
3. **Booking & Advance Input:**
   - Stage-ஐ `Booked` என மாற்றி, `Advance Amount`: **₹15,000** (UPI) பதிவு செய்யவும்.

---

#### Step B: PROJECT MANAGEMENT-ல் கொடுக்க வேண்டிய Inputs
1. **Project Creation (`/projects/new`):**
   - `Client Name`: **Vigneshwaran K**
   - `Budget`: **₹45,000** | `Final Due`: **After shoot**
   - `Event`: **1st Birthday** | Date: `2027-02-05` | Call Time: `17:00` to `21:30` | Venue: `Heritage Madurai`
   - `Crew Assigned`:
     - `Candid Photographer` ➔ **Guhan** (Payout: ₹6,000)
     - `Traditional Videographer` ➔ **Senthil Kumar** (Payout: ₹4,000)
   - `Schedule`:
     - Advance: **₹15,000** (Paid)
     - Final Balance: **₹30,000** (Due on Shoot Day: `2027-02-05`).

---

#### Step C: POST-PRODUCTION-ல் கொடுக்க வேண்டிய Inputs
1. **Data Hand-over (`/handover`):**
   - `Project`: **Vigneshwaran K**
   - `Mode`: **Google Drive Link** (`https://drive.google.com/drive/folders/vignesh-bday-raw`)
   - `Photos`: **420 Photos** | `Videos`: **22 Clips** | `Size`: **28 GB** ➔ Mark as **Approved**.
2. **Editing Board (`/post-production`):**
   - **Task 1 (Colour Edit - 420 Photos):** Assigned to **Divya S** | Due: `2027-02-08` ➔ Mark **Done**.
   - **Task 2 (Birthday Highlight Reel):** Assigned to **Vijay** | Due: `2027-02-10` ➔ Output Drive Link பேஸ்ட் செய்து **Done** ஆக்கவும்.
   - **Task 3 (Album Design - 30 Sheets):** Assigned to **Divya S** | கஸ்டமர் ஓகே செய்ததும் `Printing` கொடுத்து ஆல்பத்தை டெலிவரி செய்யவும்.
3. **Final Delivery (`/projects/[id]`):**
   - பாக்கி **₹30,000** பேமெண்ட்டை `Payments` பக்கத்தில் என்ட்ரி போட்டவுடன், புராஜெக்ட்டில் **`Release Final Drive Link`** பட்டன் ஓப்பன் ஆகும். கிளிக் செய்தால் கஸ்டமருக்கு முழு போட்டோ & வீடியோ லிங்க் சென்று புராஜெக்ட் **Completed** ஆகிவிடும்!

---

## 📊 Quick Summary Cheat-Sheet (யாருக்கு எந்தப் பக்கம்?)

| ஸ்டுடியோவில் உள்ள நபர் (Role) | தினமும் பயன்படுத்தும் முக்கிய பக்கங்கள் |
| :--- | :--- |
| **Telecaller / Lead Manager** | `All Leads`, `Meta Ads`, `Google Ads`, `Quotations` |
| **Studio Manager / Admin** | `Dashboard`, `Projects`, `Shoot Calendar`, `Data Hand-over`, `Editing Board`, `Printing` |
| **Cameraman / Crew** | `Crew Portal (/crew)` — ஷூட் தேதி பார்க்க, செலவு பில் போட, Raw Data ஒப்படைக்க |
| **Photo / Video Editor** | `Editor Portal (/work)` — எடிட்டிங் டாஸ்க் எடுக்க, கஸ்டமர் கரெக்ஷன் பார்த்து அப்லோட் செய்ய |
| **Studio Owner** | `Dashboard`, `Team Management`, `Payments`, `P&L Reports`, `Settings` |
| **Customer (Client)** | `Customer Portal (/portal)` — போட்டோ செலக்ட் செய்ய, ஆல்பம் கரெக்ஷன் சொல்ல, பேமெண்ட் கட்ட |
