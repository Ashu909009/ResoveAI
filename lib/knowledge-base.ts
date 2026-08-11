/**
 * A small, controlled knowledge base for the demo SaaS product.
 *
 * Why not RAG / a vector database? At this size (a handful of topics), an
 * embedding search adds infrastructure and failure modes without improving
 * accuracy — the whole knowledge base fits comfortably in a single prompt.
 * The AI is instructed to answer ONLY from this text and to say so plainly
 * when a topic isn't covered, which is what actually prevents hallucination
 * — not the retrieval mechanism. If this grew to hundreds of articles,
 * retrieval would become worth the added complexity; see README "What I
 * would improve if I had another week".
 */
export const KNOWLEDGE_BASE = `
# Password Reset
Customers can reset their password from the login page by clicking
"Forgot password". The reset email normally arrives within a few minutes.
Customers should check spam/junk folders and verify they entered the email
address associated with their account. If a customer has already tried this
and still has not received the email, that is NOT something this article
resolves — it requires human support to check delivery logs and the account
directly.

# Report Export
Customers can export reports from Reports > Export. Exports support CSV and
PDF formats. Most exports complete within two minutes. If an export has been
"processing" for longer than that, it usually means the report is unusually
large; splitting the date range into smaller chunks often helps.

# Billing
Customers can view and download invoices from Settings > Billing. Payment
method updates are also self-service from that page. Any billing dispute,
suspected duplicate charge, refund request, or account-specific billing
change requires human support — the AI must not approve refunds, waive
charges, or make definitive statements about a specific charge on a specific
account.

# Subscription
Customers can upgrade, downgrade, or cancel their subscription from
Settings > Subscription. Plan changes take effect at the start of the next
billing cycle unless the customer selects "apply immediately". Cancelling a
subscription does not delete existing data.

# Account Access
If a customer is locked out after too many failed login attempts, the
lockout clears automatically after 15 minutes, or they can reset their
password to regain access immediately.

# Security
Any suspected account compromise, unauthorized access, unrecognized login
location, or unexpected changes to account settings requires human support
immediately. The AI must not attempt to troubleshoot suspected security
incidents and must not ask the customer to share passwords, codes, or
recovery links in chat.

# Common Technical Issues
Slow page loads are often resolved by clearing browser cache or trying an
incognito/private window, which rules out browser extensions as the cause.
If a specific feature shows an error message, note the exact error text —
human support will need it.

# Supported Product Features
The product supports: dashboards, scheduled reports, CSV/PDF export, team
workspaces, role-based permissions (admin/member/viewer), and email
notifications. The product does NOT currently support: SSO/SAML, custom
domains, or API access on the free plan.
`.trim();
