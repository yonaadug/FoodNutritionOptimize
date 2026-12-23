import re, sys
from rdkit import Chem
from rdkit.Chem import rdDepictor
from rdkit.Chem.Draw import rdMolDraw2D
rdDepictor.SetPreferCoordGen(True)
MOLS = {
 'vitamin-c': 'OC[C@H](O)[C@H]1OC(=O)C(O)=C1O',
 'vitamin-d3': 'C[C@H](CCCC(C)C)[C@H]1CC[C@@H]\\2[C@@]1(CCC/C2=C\\C=C/3\\C[C@H](CCC3=C)O)C',
 'vitamin-a': 'CC1=C(C(CCC1)(C)C)/C=C/C(=C/C=C/C(=C/CO)/C)/C',
 'vitamin-b2': 'CC1=CC2=C(C=C1C)N(C3=NC(=O)NC(=O)C3=N2)C[C@@H]([C@@H]([C@@H](CO)O)O)O',
 'vitamin-b6': 'CC1=NC=C(C(=C1O)CO)CO',
 'vitamin-b3': 'OC(=O)c1cccnc1',
 'folate': 'C1=CC(=CC=C1C(=O)N[C@@H](CCC(=O)O)C(=O)O)NCC2=CN=C3C(=N2)C(=O)NC(=N3)N',
}
out = sys.argv[1]
for name, smi in MOLS.items():
    m = Chem.MolFromSmiles(smi)
    rdDepictor.Compute2DCoords(m)
    d = rdMolDraw2D.MolDraw2DSVG(-1, -1)
    o = d.drawOptions()
    o.useBWAtomPalette(); o.clearBackground = False; o.bondLineWidth = 1.5
    o.padding = 0.08; o.fixedBondLength = 26; o.addStereoAnnotation = False
    d.DrawMolecule(m); d.FinishDrawing()
    svg = d.GetDrawingText()
    svg = re.sub(r"<\?xml[^>]*\?>\s*", "", svg)
    svg = re.sub(r"<!--.*?-->", "", svg, flags=re.S)
    svg = re.sub(r"<rect[^>]*>\s*</rect>", "", svg)
    open(f'{out}/{name}.svg', 'w').write(svg)
    w = re.search(r"width='(\d+)px'", svg); h = re.search(r"height='(\d+)px'", svg)
    print(name, w.group(1) if w else '?', 'x', h.group(1) if h else '?', 'style' in svg)
