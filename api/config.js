// Chantio — configuration publique lue par le navigateur.
// La clé publiable Clerk (pk_…) n'est pas secrète : elle peut être servie au navigateur.
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).json({
    clerkPublishableKey: process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || process.env.CLERK_PUBLISHABLE_KEY || ''
  });
};
