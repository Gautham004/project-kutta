/* Short topic and glossary text shown beside the demonstrations. `page` is the matching lesson in learn/. */
window.KUTTA_TOPICS={
 "groups": [
  "Airfoil fundamentals",
  "Aerodynamic performance",
  "Flight conditions",
  "Airfoil selection"
 ],
 "topics": [
  {
   "id": "lift",
   "page": "lift",
   "group": 0,
   "name": "Lift and drag",
   "model": "flow",
   "text": "Lift is the part of the aerodynamic force at right angles to the oncoming air; drag is the part along it. A lifting section turns the flow downward, with lower pressure above than below.",
   "takeaway": "A section that makes the lift you need with less drag lets the aircraft fly further or longer on the same energy.",
   "link": [
    "demos.html#uav",
    "Open a mission demonstration"
   ]
  },
  {
   "id": "alpha",
   "page": "angle-of-attack",
   "group": 0,
   "name": "Angle of attack",
   "model": "flow",
   "text": "Angle of attack is the angle between the chord line and the oncoming air. Raising it turns the flow more and adds lift, by about 0.1 in cl per degree for a section at small angles in attached, low-speed flow.",
   "takeaway": "Keep a margin to stall for gusts and turns. How large it has to be depends on the aircraft, its configuration and the mission.",
   "link": [
    "demos.html#uav/rankings",
    "See it on a real section"
   ]
  },
  {
   "id": "camber",
   "page": "camber",
   "group": 0,
   "name": "Camber",
   "model": "flow",
   "text": "Camber is the curvature of the line midway between the two surfaces. It lets a section lift at zero angle of attack. Set the angle to 0° and add camber to see lift appear.",
   "takeaway": "More camber suits slow, high-lift flight. It usually brings a more nose-down pitching moment, which the aircraft has to trim.",
   "link": [
    "demos.html#uav/rankings",
    "Compare cambered sections"
   ]
  },
  {
   "id": "thick",
   "page": "thickness",
   "group": 0,
   "name": "Thickness",
   "model": "flow",
   "text": "Thickness is the greatest distance between the surfaces, given as a percentage of chord. It changes ideal lift very little but softens the suction peak at the nose, which delays leading-edge stall.",
   "takeaway": "Thickness sets how much depth is available for spars. It does not by itself decide strength or stiffness. Very thin sections often stall more abruptly.",
   "link": [
    "demos.html#ga/excluded",
    "See a thickness limit at work"
   ]
  },
  {
   "id": "chord",
   "page": "airfoil-geometry",
   "group": 0,
   "name": "Chord length",
   "model": "re",
   "text": "The chord is the straight line from leading edge to trailing edge. Section lift and drag coefficients are scaled by it, the moment coefficient by its square. Doubling the chord doubles the Reynolds number.",
   "takeaway": "Narrow, high-aspect-ratio wings cut induced drag but also lower the chord Reynolds number. On small aircraft that can cost more than it saves."
  },
  {
   "id": "cp",
   "page": "pressure-coefficient",
   "group": 0,
   "name": "Pressure distribution",
   "model": "flow",
   "text": "The pressure coefficient Cp compares local pressure with the oncoming air. The gap between the two curves, added up along the chord, is the lift.",
   "takeaway": "A steep pressure rise after the suction peak pushes the boundary layer toward separation. Gentle recovery usually means gentler stall."
  },
  {
   "id": "cl",
   "page": "lift-and-drag-coefficients",
   "group": 1,
   "name": "Lift coefficient",
   "model": "c:0",
   "text": "Section cl is lift per unit span divided by dynamic pressure and chord. It climbs almost in a straight line with angle of attack, then bends over at cl,max.",
   "takeaway": "Start from the aircraft CL that weight, wing area and speed require. Estimate the local section cl from it, then look for sections that are efficient there.",
   "link": [
    "demos.html#uav/rankings",
    "Open lift curves"
   ]
  },
  {
   "id": "clcl",
   "page": "aircraft-and-section",
   "group": 1,
   "name": "Aircraft CL and section cl",
   "model": "c:0",
   "text": "CL describes the whole aircraft or wing: lift divided by dynamic pressure and wing area. Lowercase cl describes one slice of the wing. Along a real wing the local cl varies with planform, twist and distance from the tip.",
   "takeaway": "Using CL in place of cl is a fair first guess for a simple untwisted wing. A lifting-line or AVL study gives the local values, which a study can then use directly.",
   "link": [
    "demos.html#uav/performance",
    "See section cl for a mission"
   ]
  },
  {
   "id": "cd",
   "page": "lift-and-drag-coefficients",
   "group": 1,
   "name": "Drag coefficient",
   "model": "c:1",
   "text": "Section cd combines skin friction with pressure drag. It stays low over a range of angles, then rises quickly as flow begins to separate.",
   "takeaway": "Judge drag at your cruise cl, not at its lowest point. The lowest drag often sits at a lift coefficient you never fly.",
   "link": [
    "demos.html#uav/performance",
    "Compare drag for a mission"
   ]
  },
  {
   "id": "ld",
   "page": "lift-to-drag-ratio",
   "group": 1,
   "name": "Lift-to-drag ratio",
   "model": "c:3",
   "text": "L/D is lift gained per unit of drag. For a section it can exceed 100; a complete aircraft reaches far less, because induced and parasite drag are added.",
   "takeaway": "A broad peak around your cruise cl is usually worth more than a taller, narrower one.",
   "link": [
    "demos.html#uav/performance",
    "Compare L/D for a mission"
   ]
  },
  {
   "id": "cm",
   "page": "pitching-moment",
   "group": 1,
   "name": "Pitching moment",
   "model": "c:4",
   "text": "Section cm measures the twisting tendency about the quarter chord. Ordinary cambered sections are usually negative, meaning nose-down.",
   "takeaway": "A strongly negative cm is a sign that trim will need attention. The tail load and trim drag themselves depend on tail arm, center of gravity and the whole aircraft. Tailless designs usually look for values near zero.",
   "link": [
    "demos.html#uav/trade/1",
    "Plot |cm| against L/D"
   ]
  },
  {
   "id": "polar",
   "page": "drag-polar",
   "group": 1,
   "name": "Drag polar",
   "model": "c:2",
   "text": "The polar plots lift against drag, with angle of attack running along the curve. A line from the origin that just touches the curve marks the best L/D.",
   "takeaway": "Compare sections by where the left edge of the polar sits at the lift coefficients you use.",
   "link": [
    "demos.html#uav/performance",
    "See polars for a mission"
   ]
  },
  {
   "id": "stall",
   "page": "stall",
   "group": 1,
   "name": "Stall",
   "model": "c:0",
   "text": "Beyond a certain angle the flow no longer follows the upper surface, and lift stops rising. A rounded peak means a gradual stall; a sharp one means a sudden loss.",
   "takeaway": "For trainers and hand-launched models, a gradual lift loss can matter more than a high peak. Predicted cl,max is less certain than attached-flow values, and anything past it is only indicative.",
   "link": [
    "demos.html#ga/rankings",
    "See the largest angle each section needs"
   ]
  },
  {
   "id": "re",
   "page": "reynolds-number",
   "group": 2,
   "name": "Reynolds number",
   "model": "re",
   "text": "Reynolds number compares inertia with viscosity in the flow. It rises with speed, chord and air density. Below roughly 500k, sections often lose a good deal of L/D.",
   "takeaway": "Pick sections from data at your own Reynolds number. One that shines at 3M can be mediocre at 150k.",
   "link": [
    "demos.html#uav/sensitivity",
    "See Reynolds number move a ranking"
   ]
  },
  {
   "id": "mach",
   "page": "mach-number",
   "group": 2,
   "name": "Mach number",
   "model": "mach",
   "text": "Mach number is speed relative to sound. As it grows, air compresses and the same section produces more lift per degree, until shock waves form.",
   "takeaway": "Below about Mach 0.3 the effect is small. Kutta’s engine limits its predictions to Mach 0.3. Transonic aircraft need sections and solvers built for shocks."
  },
  {
   "id": "bl",
   "page": "boundary-layer",
   "group": 2,
   "name": "Boundary layers",
   "model": "bl",
   "text": "Next to the surface, friction slows the air to a standstill. The thin region where speed recovers to its outer value is the boundary layer. The pressure gradient along the surface reshapes it.",
   "takeaway": "Most of the differences between good sections come from how they manage this thin layer."
  },
  {
   "id": "sep",
   "page": "flow-separation",
   "group": 2,
   "name": "Flow separation",
   "model": "bl",
   "text": "When pressure rises along the surface, slow air near the wall can stop and reverse. The flow then leaves the surface. Lower Λ below −12 to see it happen.",
   "takeaway": "Separation sets cl,max and stall behavior. At low Reynolds number it can also form a bubble that adds drag well before stall."
  },
  {
   "id": "lam",
   "page": "laminar-turbulent-layers",
   "group": 2,
   "name": "Laminar and turbulent flow",
   "model": "bl",
   "text": "Laminar layers slide smoothly and have less friction. Turbulent layers mix, carry more speed near the wall, and resist separation better.",
   "takeaway": "Natural-laminar sections pay off only if the wing stays smooth and clean. Check them with fixed transition before you rely on the gain."
  },
  {
   "id": "trans",
   "page": "transition",
   "group": 2,
   "name": "Transition and Ncrit",
   "model": "tr",
   "text": "Transition is where the boundary layer turns from laminar to turbulent. Ncrit describes how quiet the air is: about 9 for an average wind tunnel, 12 and above for a sailplane in calm air, 4 to 8 for turbulent air.",
   "takeaway": "Compare a section with free and fixed transition before you trust its laminar drag. Fixing transition stands in for a disturbed surface, but it is not a model of a particular roughness.",
   "link": [
    "demos.html#uav/sensitivity",
    "Compare transition cases"
   ]
  },
  {
   "id": "endurance",
   "page": "airfoils-for-endurance",
   "group": 3,
   "name": "Airfoils for endurance",
   "model": "sel",
   "text": "For a propeller aircraft, staying up longest means using the least power. That favors a high value of CL^1.5/CD, reached at a higher lift coefficient than best L/D. Jets do best near maximum L/D.",
   "takeaway": "Weight low-speed performance above cruise, and check separately that the loiter cl keeps a margin below cl,max. Kutta’s ranking does not measure that margin.",
   "link": [
    "demos.html#uav",
    "Open the UAV study"
   ]
  },
  {
   "id": "highlift",
   "page": "high-lift",
   "group": 3,
   "name": "Airfoils for high lift",
   "model": "sel",
   "text": "High-lift sections combine strong camber with a shape that keeps the flow attached. They allow slower landings or a smaller wing.",
   "takeaway": "Expect a larger pitching moment and more drag at low lift. Flaps on a moderate section may do the same job with less compromise.",
   "link": [
    "demos.html#uav/trade/0",
    "Plot landing L/D against cruise L/D"
   ]
  },
  {
   "id": "stability",
   "page": "airfoils-for-stability",
   "group": 3,
   "name": "Airfoils for stability",
   "model": "sel",
   "text": "A small section pitching moment removes one contribution to trim, but the section alone does not make an aircraft statically stable. That depends mostly on tail size and center of gravity.",
   "takeaway": "Prefer low |cm| when the tail is short or absent. Reflexed sections, whose trailing edge turns slightly upward, exist for this case.",
   "link": [
    "demos.html#ga/trade/1",
    "Plot |cm| against L/D"
   ]
  },
  {
   "id": "tradeoffs",
   "page": "structural-trade-offs",
   "group": 3,
   "name": "Structural and aerodynamic trade-offs",
   "model": "sel",
   "text": "A deeper section leaves more room for spars, fuel or batteries. Whether that saves weight depends on loads, materials and layout. More thickness usually costs some drag.",
   "takeaway": "Look at the thickness where the spars will sit, not only the maximum. The engine can use maximum thickness as a limit and as a preference.",
   "link": [
    "demos.html#ga/trade/2",
    "Plot thickness against efficiency"
   ]
  }
 ],
 "terms": [
  {
   "id": "conf",
   "name": "Solver confidence",
   "text": "NeuralFoil reports roughly how likely XFOIL would be to converge at a point. It drops far from the data the network was trained on. The ranking engine refuses a section when this value falls below 90% on the way to a target cl.",
   "takeaway": "It is not an error estimate. A value of 98% does not mean the numbers are within 2% of a wind tunnel."
  },
  {
   "id": "tie",
   "name": "Near ties",
   "text": "Scores that lie close together are flagged so that you do not read too much into the order. These studies use 3 points.",
   "takeaway": "The threshold is a reading aid. It has not been derived from a statistical uncertainty model. Small differences in score are not robust."
  },
  {
   "id": "method",
   "name": "How the score is made",
   "text": "The engine first finds the angle of attack that gives each section the target cl in every phase. It then scores lift-to-drag ratio, pitching moment and thickness between two fixed reference values, one worth 0 and one worth 100. The phase weights and preference weights turn these into one number.",
   "takeaway": "The reference values and weights are choices made for this example. A different mission needs its own. The score orders the sections within one study and has no meaning outside it."
  },
  {
   "id": "pareto",
   "name": "Pareto frontier",
   "text": "A candidate is on the frontier when no other eligible candidate is at least as good on both axes and better on one.",
   "takeaway": "Every point on the frontier is a reasonable choice. Which one to take depends on how much of one quality you would give up for the other. The comparison is drawn for this page from the engine’s results. It does not change the score."
  }
 ]
};
