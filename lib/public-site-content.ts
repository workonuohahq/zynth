export type PublicSitePage = {
  title: string;
  description: string;
  body: string;
  published: boolean;
  reviewed: boolean;
};

export type PublicSiteContent = {
  brand: {
    displayName: string;
    legalEntityName: string;
    registrationCountry: string;
    registrationNumber: string;
    businessAddress: string;
    supportEmail: string;
    supportPhone: string;
    regulatoryPosition: "not_set" | "not_licensed" | "application_pending" | "licensed" | "other";
    regulator: string;
    licenceNumber: string;
    publishCompanyDetails: boolean;
    publishContactDetails: boolean;
    publishRegulatoryDetails: boolean;
    publishSocialLinks: boolean;
    companyDetailsVerified: boolean;
    contactDetailsVerified: boolean;
    regulatoryDetailsVerified: boolean;
    socialLinksVerified: boolean;
    social: { facebook: string; instagram: string; x: string; linkedin: string; youtube: string };
  };
  seo: { siteName: string; defaultTitle: string; defaultDescription: string };
  pages: Record<string, PublicSitePage>;
};

export const DEFAULT_PUBLIC_SITE_CONTENT: PublicSiteContent = {
  brand: {
    displayName: "ZYNTH",
    legalEntityName: "",
    registrationCountry: "",
    registrationNumber: "",
    businessAddress: "",
    supportEmail: "",
    supportPhone: "",
    regulatoryPosition: "not_set",
    regulator: "",
    licenceNumber: "",
    publishCompanyDetails: false,
    publishContactDetails: false,
    publishRegulatoryDetails: false,
    publishSocialLinks: false,
    companyDetailsVerified: false,
    contactDetailsVerified: false,
    regulatoryDetailsVerified: false,
    socialLinksVerified: false,
    social: { facebook: "", instagram: "", x: "", linkedin: "", youtube: "" }
  },
  seo: {
    siteName: "ZYNTH",
    defaultTitle: "ZYNTH — Structured Saving & Investment Platform",
    defaultDescription: "Explore ZYNTH, a digital platform for structured saving cycles, portfolio visibility and secure account management."
  },
  pages: {
    about: {
      title: "About ZYNTH",
      description: "Learn about the ZYNTH digital platform and its approach to structured saving and strategy-based investing.",
      body: "ZYNTH is a digital platform designed to bring structured saving experiences, strategy-based investment access and account management together in one place. Members can review available products, manage eligible allocations and follow account activity through a secure online workspace.\n\nOur focus is clarity: presenting product information, platform rules and account activity in a way that helps members make informed decisions. Product availability, eligibility, fees and processing conditions are governed by the terms displayed for each service.\n\nZYNTH does not promise profits or guaranteed investment outcomes. Investment values can rise or fall, and members should understand the risks and applicable terms before committing funds.",
      published: true,
      reviewed: true
    },
    "how-it-works": {
      title: "How ZYNTH Works",
      description: "Understand the general steps for accessing ZYNTH services, reviewing strategies and managing an account.",
      body: "1. Create and secure your account. Complete the account steps and any verification required for the service you want to use.\n\n2. Review available products. Read each strategy or saving-cycle description, including its duration, eligibility, fees, withdrawal conditions and risk information.\n\n3. Choose whether to participate. Only proceed when you understand the product terms and can accept the possibility of loss where investment risk applies.\n\n4. Monitor your account. Use the ZYNTH workspace to review allocations, activity, balances and relevant status updates.\n\n5. Follow the applicable exit process. Withdrawals, redemptions and maturity processing are subject to the conditions shown for the relevant product and account.",
      published: true,
      reviewed: true
    },
    strategies: {
      title: "Strategies & Saving Cycles",
      description: "Explore how ZYNTH presents strategy information, structured saving cycles and portfolio activity.",
      body: "ZYNTH provides a digital interface for reviewing available saving experiences and strategy-based products. Each available product should display its own description, applicable period, minimum or maximum participation amount, fees, eligibility requirements and exit conditions.\n\nStrategy performance is not a promise of future results. Historical, indicative or displayed performance may not predict future outcomes. Capital may be at risk where a product involves investment or trading activity.\n\nFor current availability and product-specific terms, sign in to your ZYNTH account and review the information displayed before making an allocation.",
      published: true,
      reviewed: true
    },
    security: {
      title: "Security at ZYNTH",
      description: "Learn about account access controls and practical steps for keeping your ZYNTH account secure.",
      body: "ZYNTH uses authenticated account access and device and session controls to help protect member workspaces. Access to administrative and personal account areas is restricted according to account permissions.\n\nMembers should use a unique password, keep sign-in details and device access private, and sign out of devices they no longer control. ZYNTH will never need you to disclose your password or withdrawal PIN through an unsolicited message.\n\nIf you notice unfamiliar account activity or suspect that your credentials have been exposed, use the in-app customer service channel and secure your account promptly. No online service can guarantee absolute security.",
      published: true,
      reviewed: true
    },
    faq: {
      title: "Frequently Asked Questions",
      description: "Answers to common questions about ZYNTH accounts, strategies, saving cycles and withdrawals.",
      body: "What is ZYNTH?\nZYNTH is a digital platform for structured saving experiences, strategy-based products and account management.\n\nAre returns guaranteed?\nNo. ZYNTH does not promise guaranteed profits. Investment and trading activity can involve loss, and product-specific risks and terms should be reviewed before participation.\n\nHow do I see available strategies?\nSign in to your ZYNTH account and review the products currently available to your account. Availability and eligibility may vary.\n\nHow do withdrawals work?\nWithdrawal and redemption requests follow the processing rules, eligibility requirements and timelines shown for the relevant balance or product.\n\nHow do I contact support?\nUse the Customer Service feature inside your signed-in ZYNTH account. Public contact details will also appear here when configured by the administrator.",
      published: true,
      reviewed: true
    },
    contact: {
      title: "Contact ZYNTH",
      description: "Find the official ZYNTH support channels and ways to get assistance.",
      body: "For account-specific assistance, sign in to ZYNTH and use the Customer Service feature in your account workspace. This helps our support team identify the issue without asking you to share passwords, withdrawal PINs or other secret credentials.\n\nOfficial public email, phone, business address and social channels will be displayed here once they have been confirmed and published by the ZYNTH administrator.",
      published: true,
      reviewed: true
    },
    terms: {
      title: "Terms of Service",
      description: "Draft terms governing access to and use of the ZYNTH platform.",
      body: "DRAFT — NOT FOR PUBLICATION. This document is a starting outline and must be completed and reviewed by qualified legal counsel before publication.\n\nThese terms should identify the correct contracting legal entity, jurisdiction, eligibility rules, account responsibilities, prohibited conduct, product-specific terms, fees, payment and withdrawal conditions, dispute process, limitation of liability and termination provisions.\n\nDo not publish this draft as a final contract or rely on it as a substitute for legal advice.",
      published: false,
      reviewed: false
    },
    privacy: {
      title: "Privacy Policy",
      description: "Draft privacy information explaining how ZYNTH handles personal information.",
      body: "DRAFT — NOT FOR PUBLICATION. This document is a starting outline and must be completed and reviewed by qualified privacy counsel before publication.\n\nThe final policy should accurately identify the data controller, jurisdictions, categories of personal data collected, purposes and lawful bases, processors and recipients, international transfers, retention periods, security measures, user rights, complaint routes and contact details.\n\nDo not publish this draft as a final privacy notice until it accurately reflects ZYNTH's actual data practices and applicable law.",
      published: false,
      reviewed: false
    },
    "risk-disclosure": {
      title: "Investment Risk Disclosure",
      description: "Draft disclosure of material risks associated with investment and trading products.",
      body: "DRAFT — NOT FOR PUBLICATION. This document is a starting outline and must be reviewed by qualified legal and compliance professionals before publication.\n\nInvestment and trading products can involve market risk, liquidity risk, counterparty risk, operational risk, technology risk and the possible loss of some or all of the amount committed. Past performance is not a reliable indicator of future results. No return, capital protection or withdrawal date should be treated as guaranteed unless a specific enforceable product term expressly says otherwise.\n\nThe final disclosure must describe the actual products, strategy mechanics, fees, liquidity restrictions, custody arrangements and regulatory position of the responsible legal entity. Do not publish this draft as a final disclosure.",
      published: false,
      reviewed: false
    }
  }
};
