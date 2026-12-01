/**
 * KRISHI VAANI — Reusable Professional Footer Configuration
 * Single Source of Truth for Organization and Support Details.
 * 
 * GLOBAL RULE: No invented facts. Every field starts empty.
 * Items are only rendered in the UI if their corresponding config string is non-empty.
 */

const FOOTER_CONFIG = {
    supportEmail: "",
    supportPhone: "",
    whatsappNumber: "",
    officeAddress: "",
    socialLinks: {
        youtube: "",
        facebook: "",
        instagram: "",
        x: ""
    },
    orgName: "",
    privacyUrl: "",
    termsUrl: ""
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = FOOTER_CONFIG;
}
if (typeof window !== 'undefined') {
    window.FOOTER_CONFIG = FOOTER_CONFIG;
}
