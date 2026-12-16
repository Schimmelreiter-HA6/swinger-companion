"""0.18.0-fix3: „Meine Events“ – private Partys (private-card-ui) werden wie Events gelesen."""
from custom_components.swinger_companion.joy import parser

SEITE = """
<section data-date="Freitag, 08.01.2027">
<div class="card-list-ui-list-item private-card-ui premium card-ui-list-view-mobile" data-element-id="111">
<a class="card-ui-link" href="https://www.joyclub.de/event/111.testparty.html"></a>
<div class="card-ui-information-headline">Testparty</div><div class="location">Teststadt</div></div>
<div class="card-list-ui-list-item event-card-ui premium card-ui-list-view-mobile" data-element-id="222">
<a class="card-ui-link" href="https://www.joyclub.de/event/222.testevent.html"></a>
<div class="card-ui-information-headline">Testevent</div><div class="location">Anderstadt</div></div>
</section>
"""


def test_private_partys_werden_gelesen():
    karten = {k.event_id: k for k in parser.parse_registration_cards(SEITE)}
    assert set(karten) == {"111", "222"}
    assert karten["111"].title == "Testparty"
    assert karten["111"].city == "Teststadt"
    assert karten["111"].url.endswith("/event/111.testparty.html")
