# Offline Fallback Audio Files

This folder must contain 11 MP3 files for offline mode.
They are **not included in the repository** — you must generate them manually.

## How to Generate

1. Go to https://elevenlabs.io/speech-synthesis
2. Select your Indian female voice (same ELEVENLABS_VOICE_ID from .env)
3. Use Hindi + English bilingual text for each file
4. Download as MP3 and place in this folder

## Required Files and Suggested Text

| Filename | Suggested Text |
|---|---|
| `admissions.mp3` | नमस्ते! दाखिले अप्रैल से जून तक खुले हैं। आवश्यक दस्तावेज़: जन्म प्रमाण पत्र, पिछली मार्कशीट और आधार कार्ड। अधिक जानकारी के लिए कार्यालय से मिलें। Namaste! Admissions are open from April to June. Please bring birth certificate, previous marksheet, and Aadhaar card. |
| `fees.mp3` | नमस्ते! फीस की सटीक जानकारी के लिए कृपया कार्यालय स्टाफ से मिलें। Namaste! For exact fee details, please speak to the office staff directly. |
| `timing.mp3` | नमस्ते! स्कूल का समय सोमवार से शनिवार सुबह 8 बजे से दोपहर 2:30 बजे तक है। Namaste! School timings are Monday to Saturday, 8:00 AM to 2:30 PM. |
| `transport.mp3` | नमस्ते! स्कूल बस कुछ मार्गों पर उपलब्ध है। रूट की जानकारी के लिए कार्यालय से संपर्क करें। Namaste! School bus is available on select routes. Please contact the office for route details. |
| `exams.mp3` | नमस्ते! परीक्षा कार्यक्रम के लिए कृपया कार्यालय या नोटिस बोर्ड देखें। Namaste! Please check the notice board or visit the office for exam schedules. |
| `holidays.mp3` | नमस्ते! छुट्टियों की सूची के लिए कृपया नोटिस बोर्ड देखें या कार्यालय से संपर्क करें। Namaste! Please check the notice board or contact the office for the holiday schedule. |
| `principal.mp3` | नमस्ते! प्रिंसिपल से मिलने के लिए कृपया पहले कार्यालय में अपॉइंटमेंट लें। Namaste! To meet the principal, please take an appointment from the office first. |
| `results.mp3` | नमस्ते! परीक्षा परिणाम के लिए कृपया कार्यालय या नोटिस बोर्ड देखें। Namaste! For exam results, please visit the office or check the notice board. |
| `uniform.mp3` | नमस्ते! यूनिफॉर्म की जानकारी के लिए कृपया कार्यालय स्टाफ से मिलें। Namaste! For uniform details, please speak to the office staff. |
| `library.mp3` | नमस्ते! पुस्तकालय स्कूल के समय के दौरान खुला रहता है। पुस्तकें जारी करने के लिए अपना स्कूल ID कार्ड लाएं। Namaste! The library is open during school hours. Please bring your school ID card to borrow books. |
| `generic.mp3` | नमस्ते! आपके सवाल के लिए कृपया कार्यालय में पधारें। हमारे स्टाफ आपकी मदद करेंगे। Namaste! For your query, please visit the school office. Our staff will be happy to help you. |

## Notes

- Use the same voice as ELEVENLABS_VOICE_ID in your .env file
- Recommended settings: model `eleven_flash_v2_5`, language `hi` (Hindi)
- Keep each file under 30 seconds
- Save as MP3, 44100 Hz, 128 kbps
- File names must match exactly (all lowercase)
