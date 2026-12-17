# Politique de sécurité

## Signaler une vulnérabilité

Merci de **ne pas ouvrir d'issue publique** pour une faille de sécurité.

Utilise le signalement privé de GitHub : onglet **Security → Report a vulnerability** de ce dépôt.
Tu recevras une réponse dès que possible ; une fois la faille corrigée, elle pourra être rendue publique.

## Versions prises en charge

Seule la version publiée sur GitHub Pages (branche `main`) reçoit des correctifs.

## Ce que fait le dépôt

- Les dépendances npm et les actions GitHub sont surveillées par Dependabot.
- Le code et les workflows sont analysés par CodeQL.
- Les actions GitHub sont épinglées par SHA et les workflows n'ont que les droits nécessaires.
- Chaque pull request passe l'audit npm, les tests et le build avant fusion.
